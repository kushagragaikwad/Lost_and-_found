import crypto from 'node:crypto';
import express from 'express';
import multer from 'multer';
import type { DatabaseSync } from 'node:sqlite';
import {
  clearSessionCookie,
  csrfProtection,
  getClientIp,
  hashPassword,
  logAudit,
  rateLimit,
  requireAuth,
  requireRole,
  sanitizeText,
  setSessionCookie,
  signJwt,
  validateImageMagicBytes,
  validatePasswordPolicy,
  verifyPassword,
} from './security.ts';
import { getMatchingSettings, runMatchingForItem } from './matching.ts';
import { getNodeDbConfigStatus, resetAndSeedDemo } from './db.ts';

const VALID_CATEGORIES = new Set(['Electronics', 'Documents', 'Accessories', 'Others']);
const VALID_TYPES = new Set(['lost', 'found']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 1024 * 1024 }, // 1 MB max per spec
});

function fieldError(res: express.Response, status: number, code: string, message: string, fields: Record<string, string> = {}) {
  return res.status(status).json({ error: { code, message, fields } });
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function isValidDateStr(d: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const dt = new Date(`${d}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return false;
  const today = new Date().toISOString().slice(0, 10);
  return d <= today;
}

function escapeCsv(val: unknown): string {
  const s = val == null ? '' : String(val);
  // Prevent CSV formula injection
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function createApiRouter(db: DatabaseSync): express.Router {
  const router = express.Router();
  const brandName = process.env.BRAND_NAME || 'Findwell';

  router.use(csrfProtection);

  // Health
  router.get('/health', (_req, res) => {
    const start = Date.now();
    const cfgStatus = getNodeDbConfigStatus();
    if (cfgStatus.db === 'error') {
      return res.status(503).json({
        ok: false,
        db: 'error',
        reason: cfgStatus.reason || 'connection failed',
        brand: brandName,
        version: '1.0.0',
        latency_ms: Date.now() - start,
      });
    }
    db.prepare('SELECT 1').get();
    res.json({
      ok: true,
      db: 'sqlite-demo',
      brand: brandName,
      version: '1.0.0',
      latency_ms: Date.now() - start,
    });
  });

  // Docs summary endpoint
  router.get('/docs', (_req, res) => {
    res.json({
      service: `${brandName} Lost and Found API v1.0`,
      endpoints: [
        'POST /api/auth/register', 'POST /api/auth/login', 'POST /api/auth/logout', 'GET /api/auth/me',
        'POST /api/auth/change-password', 'POST /api/items', 'GET /api/items/mine', 'GET /api/items/:id',
        'PATCH /api/items/:id', 'DELETE /api/items/:id', 'POST /api/items/:id/image', 'GET /api/items/:id/image',
        'POST /api/items/:id/flag', 'GET /api/search', 'GET /api/items/:id/matches', 'POST /api/matches/:id/dismiss',
        'POST /api/claims', 'GET /api/claims/mine', 'GET /api/claims/:id', 'POST /api/claims/:id/cancel',
        'GET /api/staff/claims', 'POST /api/claims/:id/approve', 'POST /api/claims/:id/reject', 'POST /api/claims/:id/return',
        'GET /api/notifications', 'GET /api/notifications/unread-count', 'POST /api/notifications/:id/read', 'POST /api/notifications/read-all',
        'GET /api/admin/stats', 'GET /api/admin/users', 'POST /api/admin/users', 'PATCH /api/admin/users/:id',
        'POST /api/admin/users/:id/reset-password', 'GET /api/admin/items', 'POST /api/admin/items/:id/moderate',
        'GET /api/admin/flags', 'POST /api/admin/flags/:id/resolve', 'GET /api/admin/audit', 'GET/PUT /api/admin/settings',
      ],
    });
  });

  // AUTH
  router.post('/auth/register', rateLimit('auth', 20, 60_000), (req, res) => {
    const name = sanitizeText(req.body?.name, 120);
    const email = sanitizeText(req.body?.email, 190).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const phone = sanitizeText(req.body?.phone, 30) || null;
    const department = sanitizeText(req.body?.department, 120) || null;

    const fields: Record<string, string> = {};
    if (name.length < 2) fields.name = 'Enter your full name (at least 2 characters).';
    if (!isValidEmail(email)) fields.email = 'Enter a valid email address.';
    const pwdErr = validatePasswordPolicy(password);
    if (pwdErr) fields.password = pwdErr;
    if (Object.keys(fields).length > 0) {
      return fieldError(res, 422, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', fields);
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      return fieldError(res, 409, 'DUPLICATE_EMAIL', 'An account with this email already exists.', {
        email: 'This email address is already registered.',
      });
    }

    const pwdHash = hashPassword(password);
    let userId: number;
    try {
      const result = db
        .prepare('INSERT INTO users (name, email, password_hash, role, phone, department) VALUES (?, ?, ?, ?, ?, ?)')
        .run(name, email, pwdHash, 'user', phone, department);
      userId = Number(result.lastInsertRowid);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('UNIQUE')) {
        return fieldError(res, 409, 'DUPLICATE_EMAIL', 'An account with this email already exists.', {
          email: 'This email address is already registered.',
        });
      }
      throw err;
    }
    const user = db
      .prepare('SELECT id, name, email, role, phone, department, is_active, created_at FROM users WHERE id = ?')
      .get(userId) as Record<string, unknown>;

    const expMinutes = Number(process.env.JWT_EXPIRE_MINUTES || 480);
    const token = signJwt({ sub: userId, role: 'user' }, expMinutes);
    setSessionCookie(req, res, token, expMinutes);
    logAudit(db, userId, 'user', 'AUTH_REGISTER', 'user', userId, { email }, getClientIp(req));
    res.status(201).json({ user, token });
  });

  router.post('/auth/login', rateLimit('login', 25, 60_000), (req, res) => {
    const email = sanitizeText(req.body?.email, 190).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const rememberMe = Boolean(req.body?.remember_me);

    if (!email || !password) {
      const missing: Record<string, string> = {};
      if (!email) missing.email = 'Email is required.';
      if (!password) missing.password = 'Password is required.';
      return fieldError(res, 422, 'VALIDATION_ERROR', 'Email and password are required.', missing);
    }

    const user = db
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(email) as
      | {
          id: number;
          name: string;
          email: string;
          password_hash: string;
          role: 'user' | 'security' | 'admin';
          phone: string | null;
          department: string | null;
          is_active: number;
          failed_logins: number;
          locked_until: string | null;
          created_at: string;
        }
      | undefined;

    const ip = getClientIp(req);
    if (!user) {
      logAudit(db, null, 'anonymous', 'AUTH_LOGIN_FAILED', 'user', null, { email, reason: 'unknown_email' }, ip);
      return fieldError(res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    if (!user.is_active) {
      logAudit(db, user.id, user.role, 'AUTH_LOGIN_DISABLED', 'user', user.id, { email }, ip);
      return fieldError(res, 403, 'ACCOUNT_DISABLED', 'This account has been deactivated by an administrator.');
    }

    if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
      return fieldError(res, 423, 'ACCOUNT_LOCKED', 'Too many failed attempts. Please wait a few minutes before trying again.');
    }

    if (!verifyPassword(password, user.password_hash)) {
      const maxFails = Number(process.env.LOGIN_MAX_FAILS || 5);
      const lockMins = Number(process.env.LOGIN_LOCK_MINUTES || 15);
      const nextFails = (user.failed_logins || 0) + 1;
      const lockedUntil = nextFails >= maxFails ? new Date(Date.now() + lockMins * 60_000).toISOString() : null;
      db.prepare('UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?').run(nextFails, lockedUntil, user.id);
      logAudit(db, user.id, user.role, lockedUntil ? 'AUTH_LOCKOUT' : 'AUTH_LOGIN_FAILED', 'user', user.id, { fails: nextFails }, ip);
      return fieldError(res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    db.prepare("UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = datetime('now') WHERE id = ?").run(
      user.id,
    );

    const expMinutes = rememberMe ? 60 * 24 * 7 : Number(process.env.JWT_EXPIRE_MINUTES || 480);
    const token = signJwt({ sub: user.id, role: user.role }, expMinutes);
    setSessionCookie(req, res, token, expMinutes);

    const safeUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone,
      department: user.department,
      is_active: user.is_active,
      created_at: user.created_at,
    };
    res.json({ user: safeUser, token });
  });

  router.post('/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  router.get('/auth/me', (req, res) => {
    if (!req.user) {
      return res.json({ authenticated: false, user: null });
    }
    res.json({ authenticated: true, user: req.user });
  });

  router.patch('/auth/profile', requireAuth, (req, res) => {
    const name = sanitizeText(req.body?.name, 120);
    const phone = sanitizeText(req.body?.phone, 30) || null;
    const department = sanitizeText(req.body?.department, 120) || null;
    if (name.length < 2) {
      return fieldError(res, 422, 'VALIDATION_ERROR', 'Name must be at least 2 characters.', {
        name: 'Name must be at least 2 characters.',
      });
    }
    db.prepare('UPDATE users SET name = ?, phone = ?, department = ? WHERE id = ?').run(
      name,
      phone,
      department,
      req.user!.id,
    );
    const updated = db
      .prepare('SELECT id, name, email, role, phone, department, is_active, created_at, last_login_at FROM users WHERE id = ?')
      .get(req.user!.id);
    res.json({ user: updated });
  });

  router.post('/auth/change-password', requireAuth, (req, res) => {
    const currentPassword = typeof req.body?.current_password === 'string' ? req.body.current_password : '';
    const newPassword = typeof req.body?.new_password === 'string' ? req.body.new_password : '';

    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as { password_hash: string };
    if (!verifyPassword(currentPassword, row.password_hash)) {
      return fieldError(res, 422, 'WRONG_PASSWORD', 'Current password is incorrect.', {
        current_password: 'Incorrect current password.',
      });
    }
    const err = validatePasswordPolicy(newPassword);
    if (err) {
      return fieldError(res, 422, 'VALIDATION_ERROR', err, { new_password: err });
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), req.user!.id);
    logAudit(db, req.user!.id, req.user!.role, 'AUTH_PASSWORD_CHANGED', 'user', req.user!.id, {}, getClientIp(req));
    res.json({ ok: true });
  });

  // ITEMS
  router.post('/items', requireAuth, rateLimit('create_item', 30, 60_000), (req, res) => {
    const idempKey = sanitizeText(req.headers['idempotency-key'] || req.body?.idempotency_key, 128) || null;
    if (idempKey) {
      const existing = db.prepare('SELECT * FROM items WHERE idempotency_key = ?').get(idempKey) as Record<string, unknown> | undefined;
      if (existing) {
        return res.status(200).json({ item: existing, matches: [], deduplicated: true });
      }
    }

    const type = sanitizeText(req.body?.type, 10);
    const name = sanitizeText(req.body?.name, 120);
    const category = sanitizeText(req.body?.category, 40);
    const description = sanitizeText(req.body?.description, 2000);
    const event_date = sanitizeText(req.body?.event_date, 10);
    const location = sanitizeText(req.body?.location, 160);
    const hidden_details = type === 'found' ? sanitizeText(req.body?.hidden_details, 1000) || null : null;

    const fields: Record<string, string> = {};
    if (!VALID_TYPES.has(type)) fields.type = 'Type must be lost or found.';
    if (name.length < 2) fields.name = 'Item name must be at least 2 characters.';
    if (!VALID_CATEGORIES.has(category)) fields.category = 'Select a valid category.';
    if (description.length < 5) fields.description = 'Add a short description (at least 5 characters).';
    if (!isValidDateStr(event_date)) fields.event_date = 'Provide a valid date (not in the future).';
    if (location.length < 2) fields.location = 'Specify a campus location.';

    if (Object.keys(fields).length > 0) {
      return fieldError(res, 422, 'VALIDATION_ERROR', 'Please check the highlighted fields.', fields);
    }

    const txResult = db.prepare(
      `INSERT INTO items (type, name, category, description, event_date, location, status, owner_id, hidden_details, idempotency_key)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
    ).run(type, name, category, description, event_date, location, req.user!.id, hidden_details, idempKey);

    const newId = Number(txResult.lastInsertRowid);
    runMatchingForItem(db, newId);

    const item = db.prepare('SELECT * FROM items WHERE id = ?').get(newId) as Record<string, unknown>;
    const matches =
      type === 'lost'
        ? db
            .prepare(
              `SELECT m.id, m.score, m.reasons, m.status, i.id as found_id, i.name as found_name, i.location as found_location, i.event_date as found_date, i.category
               FROM matches m JOIN items i ON i.id = m.found_id
               WHERE m.lost_id = ? AND m.status = 'suggested' AND i.is_deleted = 0 AND i.moderation_state != 'removed'
               ORDER BY m.score DESC`,
            )
            .all(newId)
        : [];

    res.status(201).json({
      item,
      matches: matches.map((m: Record<string, unknown>) => ({
        ...m,
        reasons: JSON.parse(String(m.reasons || '[]')),
      })),
    });
  });

  router.get('/items/mine', requireAuth, (req, res) => {
    const typeFilter = sanitizeText(req.query.type, 10);
    let sql = `SELECT i.id, i.type, i.name, i.category, i.description, i.event_date, i.location, i.status, i.moderation_state, i.created_at,
               EXISTS(SELECT 1 FROM item_images im WHERE im.item_id = i.id) as has_image,
               (SELECT COUNT(*) FROM matches m WHERE m.lost_id = i.id AND m.status = 'suggested') as match_count
               FROM items i WHERE i.owner_id = ? AND i.is_deleted = 0`;
    const params: (string | number)[] = [req.user!.id];
    if (VALID_TYPES.has(typeFilter)) {
      sql += ' AND i.type = ?';
      params.push(typeFilter);
    }
    sql += ' ORDER BY i.created_at DESC, i.id DESC';
    const rows = db.prepare(sql).all(...params);
    res.json({ items: rows });
  });

  router.get('/items/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return fieldError(res, 404, 'NOT_FOUND', 'Item not found.');
    }
    const item = db
      .prepare(
        `SELECT i.*, u.name as owner_name,
         EXISTS(SELECT 1 FROM item_images im WHERE im.item_id = i.id) as has_image,
         (SELECT COUNT(*) FROM claims c WHERE c.found_item_id = i.id AND c.status = 'pending') as pending_claims
         FROM items i JOIN users u ON u.id = i.owner_id WHERE i.id = ?`,
      )
      .get(id) as Record<string, unknown> | undefined;

    if (!item || Number(item.is_deleted) === 1 || (item.moderation_state === 'removed' && (!req.user || req.user.role === 'user'))) {
      return fieldError(res, 404, 'NOT_FOUND', 'Item not found.');
    }

    const isStaff = req.user && (req.user.role === 'security' || req.user.role === 'admin');
    const isOwner = req.user && req.user.id === Number(item.owner_id);
    if (!isStaff && !isOwner) {
      delete item.hidden_details;
    }

    const similar = db
      .prepare(
        `SELECT id, type, name, category, location, event_date, status,
         EXISTS(SELECT 1 FROM item_images im WHERE im.item_id = items.id) as has_image
         FROM items
         WHERE category = ? AND id != ? AND is_deleted = 0 AND moderation_state != 'removed' AND status IN ('active','matched')
         ORDER BY created_at DESC LIMIT 4`,
      )
      .all(String(item.category), id);

    res.json({ item, similar });
  });

  router.patch('/items/:id', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM items WHERE id = ? AND is_deleted = 0').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) return fieldError(res, 404, 'NOT_FOUND', 'Item not found.');

    const isAdmin = req.user!.role === 'admin';
    if (Number(existing.owner_id) !== req.user!.id && !isAdmin) {
      return fieldError(res, 403, 'FORBIDDEN', 'You can only edit your own reports.');
    }
    if (!isAdmin && !['active', 'matched'].includes(String(existing.status))) {
      return fieldError(res, 409, 'NOT_EDITABLE', 'Only active reports can be edited.');
    }

    const name = req.body?.name !== undefined ? sanitizeText(req.body.name, 120) : String(existing.name);
    const category = req.body?.category !== undefined ? sanitizeText(req.body.category, 40) : String(existing.category);
    const description =
      req.body?.description !== undefined ? sanitizeText(req.body.description, 2000) : String(existing.description);
    const event_date =
      req.body?.event_date !== undefined ? sanitizeText(req.body.event_date, 10) : String(existing.event_date);
    const location = req.body?.location !== undefined ? sanitizeText(req.body.location, 160) : String(existing.location);
    const hidden_details =
      existing.type === 'found' && req.body?.hidden_details !== undefined
        ? sanitizeText(req.body.hidden_details, 1000) || null
        : (existing.hidden_details as string | null);

    const fields: Record<string, string> = {};
    if (name.length < 2) fields.name = 'Item name must be at least 2 characters.';
    if (!VALID_CATEGORIES.has(category)) fields.category = 'Select a valid category.';
    if (description.length < 5) fields.description = 'Description must be at least 5 characters.';
    if (!isValidDateStr(event_date)) fields.event_date = 'Provide a valid date (not in the future).';
    if (location.length < 2) fields.location = 'Location is required.';
    if (Object.keys(fields).length > 0) {
      return fieldError(res, 422, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', fields);
    }

    db.prepare(
      `UPDATE items SET name = ?, category = ?, description = ?, event_date = ?, location = ?, hidden_details = ?, updated_at = datetime('now') WHERE id = ?`,
    ).run(name, category, description, event_date, location, hidden_details, id);

    runMatchingForItem(db, id);
    const updated = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
    res.json({ item: updated });
  });

  router.delete('/items/:id', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM items WHERE id = ? AND is_deleted = 0').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) return fieldError(res, 404, 'NOT_FOUND', 'Item not found.');

    const isAdmin = req.user!.role === 'admin';
    if (Number(existing.owner_id) !== req.user!.id && !isAdmin) {
      return fieldError(res, 403, 'FORBIDDEN', 'You can only delete your own reports.');
    }
    if (!isAdmin && !['active', 'matched'].includes(String(existing.status))) {
      return fieldError(res, 409, 'NOT_DELETABLE', 'Only active reports can be deleted.');
    }

    db.prepare("UPDATE items SET is_deleted = 1, status = 'closed', updated_at = datetime('now') WHERE id = ?").run(id);
    logAudit(db, req.user!.id, req.user!.role, 'ITEM_DELETED', 'item', id, {}, getClientIp(req));
    res.json({ ok: true });
  });

  router.post(
    '/items/:id/image',
    requireAuth,
    (req, res, next) => {
      upload.single('file')(req, res, (err) => {
        if (err) {
          return fieldError(res, 413, 'FILE_TOO_LARGE', 'Image must be 1 MB or smaller.');
        }
        next();
      });
    },
    (req, res) => {
      const id = Number(req.params.id);
      const item = db.prepare('SELECT id, owner_id FROM items WHERE id = ? AND is_deleted = 0').get(id) as
        | { id: number; owner_id: number }
        | undefined;
      if (!item) return fieldError(res, 404, 'NOT_FOUND', 'Item not found.');
      if (item.owner_id !== req.user!.id && req.user!.role !== 'admin') {
        return fieldError(res, 403, 'FORBIDDEN', 'You cannot modify this report.');
      }
      if (!req.file || !req.file.buffer) {
        return fieldError(res, 422, 'MISSING_FILE', 'Please attach an image file.');
      }
      const mime = validateImageMagicBytes(req.file.buffer);
      if (!mime) {
        return fieldError(res, 422, 'INVALID_IMAGE', 'Only JPEG, PNG, or WebP images are supported.');
      }
      db.prepare(
        `INSERT INTO item_images (item_id, mime, bytes, width, height) VALUES (?, ?, ?, 0, 0)
         ON CONFLICT(item_id) DO UPDATE SET mime = excluded.mime, bytes = excluded.bytes`,
      ).run(id, mime, req.file.buffer);
      res.json({ ok: true, mime, size: req.file.buffer.length });
    },
  );

  router.get('/items/:id/image', (req, res) => {
    const id = Number(req.params.id);
    const row = db
      .prepare(
        `SELECT im.mime, im.bytes FROM item_images im
         JOIN items i ON i.id = im.item_id
         WHERE im.item_id = ? AND i.is_deleted = 0 AND i.moderation_state != 'removed'`,
      )
      .get(id) as { mime: string; bytes: Uint8Array } | undefined;
    if (!row) {
      return res.status(404).end();
    }
    res.setHeader('Content-Type', row.mime);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(Buffer.from(row.bytes));
  });

  router.post('/items/:id/flag', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const reason = sanitizeText(req.body?.reason, 500);
    if (reason.length < 5) {
      return fieldError(res, 422, 'VALIDATION_ERROR', 'Please provide a reason (at least 5 characters).', {
        reason: 'Please describe why you are reporting this listing.',
      });
    }
    const item = db.prepare('SELECT id FROM items WHERE id = ? AND is_deleted = 0').get(id);
    if (!item) return fieldError(res, 404, 'NOT_FOUND', 'Item not found.');

    db.prepare('INSERT INTO flags (item_id, reporter_id, reason) VALUES (?, ?, ?)').run(id, req.user!.id, reason);
    db.prepare("UPDATE items SET moderation_state = 'flagged' WHERE id = ? AND moderation_state = 'ok'").run(id);
    logAudit(db, req.user!.id, req.user!.role, 'ITEM_FLAGGED', 'item', id, { reason }, getClientIp(req));
    res.status(201).json({ ok: true });
  });

  // SEARCH (REQ-SEARCH-01..05, REQ-SAFE-04)
  router.get('/search', (req, res) => {
    const q = sanitizeText(req.query.q, 120);
    const type = sanitizeText(req.query.type, 10);
    const category = sanitizeText(req.query.category, 40);
    const location = sanitizeText(req.query.location, 120);
    const dateFrom = sanitizeText(req.query.date_from, 10);
    const dateTo = sanitizeText(req.query.date_to, 10);
    const status = sanitizeText(req.query.status, 20);
    const sort = sanitizeText(req.query.sort, 20) || 'newest';
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(24, Math.max(1, Number(req.query.page_size || 12)));

    const where: string[] = ['i.is_deleted = 0', "i.moderation_state != 'removed'", "i.status != 'removed'"];
    const params: (string | number)[] = [];

    if (VALID_TYPES.has(type)) {
      where.push('i.type = ?');
      params.push(type);
    }
    if (VALID_CATEGORIES.has(category)) {
      where.push('i.category = ?');
      params.push(category);
    }
    if (location) {
      where.push('LOWER(i.location) LIKE ?');
      params.push(`%${location.toLowerCase()}%`);
    }
    if (dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
      where.push('i.event_date >= ?');
      params.push(dateFrom);
    }
    if (dateTo && /^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
      where.push('i.event_date <= ?');
      params.push(dateTo);
    }
    if (status && status !== 'all') {
      if (status === 'active') {
        where.push("i.status IN ('active', 'matched')");
      } else if (['matched', 'claimed', 'returned'].includes(status)) {
        where.push('i.status = ?');
        params.push(status);
      }
    } else if (!status) {
      where.push("i.status IN ('active', 'matched', 'claimed', 'returned')");
    }

    if (q) {
      const tokens = q
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length >= 2)
        .slice(0, 6);
      if (tokens.length > 0) {
        const tokenClauses = tokens.map(() => '(LOWER(i.name) LIKE ? OR LOWER(i.description) LIKE ? OR LOWER(i.location) LIKE ?)');
        where.push(`(${tokenClauses.join(' AND ')})`);
        for (const t of tokens) {
          const like = `%${t}%`;
          params.push(like, like, like);
        }
      } else {
        const like = `%${q.toLowerCase()}%`;
        where.push('(LOWER(i.name) LIKE ? OR LOWER(i.description) LIKE ?)');
        params.push(like, like);
      }
    }

    const whereSql = where.join(' AND ');
    const countRow = db.prepare(`SELECT COUNT(*) as c FROM items i WHERE ${whereSql}`).get(...params) as { c: number };

    let orderSql = 'i.event_date DESC, i.id DESC';
    if (sort === 'oldest') orderSql = 'i.event_date ASC, i.id ASC';

    const offset = (page - 1) * pageSize;
    const rows = db
      .prepare(
        `SELECT i.id, i.type, i.name, i.category, i.description, i.event_date, i.location, i.status, i.created_at,
         u.name as owner_name,
         EXISTS(SELECT 1 FROM item_images im WHERE im.item_id = i.id) as has_image,
         (SELECT COUNT(*) FROM claims c WHERE c.found_item_id = i.id AND c.status = 'pending') as pending_claims
         FROM items i JOIN users u ON u.id = i.owner_id
         WHERE ${whereSql}
         ORDER BY ${orderSql}
         LIMIT ? OFFSET ?`,
      )
      .all(...params, pageSize, offset);

    res.json({
      total: countRow.c,
      page,
      page_size: pageSize,
      items: rows,
      suggestions:
        countRow.c === 0
          ? {
              locations: ['Library', 'Cafeteria', 'Block A', 'Block B', 'Auditorium', 'Sports Ground'],
              categories: ['Electronics', 'Documents', 'Accessories', 'Others'],
            }
          : null,
    });
  });

  // MATCHES
  router.get('/items/:id/matches', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const item = db.prepare('SELECT id, type, owner_id FROM items WHERE id = ? AND is_deleted = 0').get(id) as
      | { id: number; type: string; owner_id: number }
      | undefined;
    if (!item) return fieldError(res, 404, 'NOT_FOUND', 'Item not found.');

    const isStaff = req.user!.role === 'security' || req.user!.role === 'admin';
    if (item.owner_id !== req.user!.id && !isStaff) {
      return fieldError(res, 403, 'FORBIDDEN', 'Only the report owner or authorized staff can view match suggestions.');
    }

    const col = item.type === 'lost' ? 'm.lost_id' : 'm.found_id';
    const joinCol = item.type === 'lost' ? 'm.found_id' : 'm.lost_id';
    const rows = db
      .prepare(
        `SELECT m.id, m.lost_id, m.found_id, m.score, m.reasons, m.status, m.created_at,
         o.id as match_item_id, o.type as match_type, o.name as match_name, o.category as match_category,
         o.location as match_location, o.event_date as match_date, o.status as match_status,
         EXISTS(SELECT 1 FROM item_images im WHERE im.item_id = o.id) as has_image
         FROM matches m JOIN items o ON o.id = ${joinCol}
         WHERE ${col} = ? AND m.status != 'dismissed' AND o.is_deleted = 0 AND o.moderation_state != 'removed'
         ORDER BY m.score DESC`,
      )
      .all(id) as Array<Record<string, unknown>>;

    res.json({
      note: 'These are rule-based possible matches. Ownership is verified by authorized campus staff before handover.',
      matches: rows.map((r) => ({ ...r, reasons: JSON.parse(String(r.reasons || '[]')) })),
    });
  });

  router.post('/matches/:id/dismiss', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const match = db
      .prepare(
        `SELECT m.id, l.owner_id as lost_owner_id FROM matches m JOIN items l ON l.id = m.lost_id WHERE m.id = ?`,
      )
      .get(id) as { id: number; lost_owner_id: number } | undefined;
    if (!match) return fieldError(res, 404, 'NOT_FOUND', 'Match not found.');
    if (match.lost_owner_id !== req.user!.id && req.user!.role === 'user') {
      return fieldError(res, 403, 'FORBIDDEN', 'Not allowed to dismiss this suggestion.');
    }
    db.prepare("UPDATE matches SET status = 'dismissed' WHERE id = ?").run(id);
    res.json({ ok: true });
  });

  // CLAIMS
  router.post('/claims', requireAuth, rateLimit('claims', 15, 60_000), (req, res) => {
    const foundItemId = Number(req.body?.found_item_id);
    const lostItemId = req.body?.lost_item_id ? Number(req.body.lost_item_id) : null;
    const identifyingInfo = sanitizeText(req.body?.identifying_info, 2000);

    const fields: Record<string, string> = {};
    if (!Number.isInteger(foundItemId) || foundItemId <= 0) fields.found_item_id = 'Select a valid found item.';
    if (identifyingInfo.length < 20) {
      fields.identifying_info = 'Provide specific identifying details (at least 20 characters) for staff verification.';
    }
    if (Object.keys(fields).length > 0) {
      return fieldError(res, 422, 'VALIDATION_ERROR', 'Please provide sufficient identifying information.', fields);
    }

    const found = db
      .prepare("SELECT * FROM items WHERE id = ? AND is_deleted = 0 AND moderation_state != 'removed'")
      .get(foundItemId) as Record<string, unknown> | undefined;
    if (!found || found.type !== 'found') {
      return fieldError(res, 404, 'NOT_FOUND', 'Found item not available.');
    }
    if (!['active', 'matched'].includes(String(found.status))) {
      return fieldError(res, 409, 'NOT_CLAIMABLE', 'This item is no longer open for claims.');
    }
    if (Number(found.owner_id) === req.user!.id) {
      return fieldError(res, 400, 'SELF_CLAIM', 'You cannot submit a claim on an item you reported as found.');
    }

    const dup = db
      .prepare("SELECT id FROM claims WHERE found_item_id = ? AND claimant_id = ? AND status = 'pending'")
      .get(foundItemId, req.user!.id);
    if (dup) {
      return fieldError(res, 409, 'DUPLICATE_CLAIM', 'You already have a pending claim for this item.');
    }

    const result = db
      .prepare(
        `INSERT INTO claims (found_item_id, claimant_id, lost_item_id, identifying_info, status)
         VALUES (?, ?, ?, ?, 'pending')`,
      )
      .run(foundItemId, req.user!.id, lostItemId, identifyingInfo);
    const claimId = Number(result.lastInsertRowid);

    // Notify staff
    const staff = db.prepare("SELECT id FROM users WHERE role IN ('security', 'admin') AND is_active = 1").all() as Array<{
      id: number;
    }>;
    const insertNotif = db.prepare(
      "INSERT INTO notifications (user_id, type, title, body, link) VALUES (?, 'claim_submitted', ?, ?, ?)",
    );
    for (const s of staff) {
      insertNotif.run(
        s.id,
        `New claim on "${found.name}"`,
        `${req.user!.name} submitted identifying details for review.`,
        '/app#/staff/claims',
      );
    }
    logAudit(db, req.user!.id, req.user!.role, 'CLAIM_SUBMITTED', 'claim', claimId, { found_item_id: foundItemId }, getClientIp(req));
    const claim = db.prepare('SELECT * FROM claims WHERE id = ?').get(claimId);
    res.status(201).json({ claim });
  });

  router.get('/claims/mine', requireAuth, (req, res) => {
    const rows = db
      .prepare(
        `SELECT c.*, i.name as item_name, i.category as item_category, i.location as item_location,
         i.event_date as item_date, i.status as item_status
         FROM claims c JOIN items i ON i.id = c.found_item_id
         WHERE c.claimant_id = ?
         ORDER BY c.created_at DESC, c.id DESC`,
      )
      .all(req.user!.id);
    res.json({ claims: rows });
  });

  router.get('/claims/:id', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const claim = db
      .prepare(
        `SELECT c.*, i.name as item_name, i.category as item_category, i.location as item_location, i.description as item_description,
         i.hidden_details as item_hidden_details, u.name as claimant_name, u.email as claimant_email
         FROM claims c JOIN items i ON i.id = c.found_item_id JOIN users u ON u.id = c.claimant_id
         WHERE c.id = ?`,
      )
      .get(id) as Record<string, unknown> | undefined;
    if (!claim) return fieldError(res, 404, 'NOT_FOUND', 'Claim not found.');

    const isStaff = req.user!.role === 'security' || req.user!.role === 'admin';
    if (Number(claim.claimant_id) !== req.user!.id && !isStaff) {
      return fieldError(res, 403, 'FORBIDDEN', 'Claim details are private.');
    }
    if (!isStaff) {
      delete claim.item_hidden_details;
    }
    res.json({ claim });
  });

  router.post('/claims/:id/cancel', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const claim = db.prepare('SELECT * FROM claims WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!claim) return fieldError(res, 404, 'NOT_FOUND', 'Claim not found.');
    if (Number(claim.claimant_id) !== req.user!.id) {
      return fieldError(res, 403, 'FORBIDDEN', 'You can only cancel your own claim.');
    }
    if (claim.status !== 'pending') {
      return fieldError(res, 409, 'INVALID_STATUS', 'Only pending claims can be cancelled.');
    }
    db.prepare("UPDATE claims SET status = 'cancelled' WHERE id = ?").run(id);
    res.json({ ok: true });
  });

  // STAFF VERIFICATION & HANDOVER (security + admin)
  router.get('/staff/claims', requireRole('security', 'admin'), (req, res) => {
    const status = sanitizeText(req.query.status, 20);
    let sql = `SELECT c.*, i.name as item_name, i.category as item_category, i.location as item_location,
               i.event_date as item_date, i.description as item_description, i.hidden_details as item_hidden_details,
               i.status as item_status, i.owner_id as finder_id,
               u.name as claimant_name, u.email as claimant_email, u.department as claimant_department, u.phone as claimant_phone,
               f.name as finder_name
               FROM claims c
               JOIN items i ON i.id = c.found_item_id
               JOIN users u ON u.id = c.claimant_id
               JOIN users f ON f.id = i.owner_id`;
    const params: string[] = [];
    if (status && ['pending', 'approved', 'rejected', 'returned', 'cancelled'].includes(status)) {
      sql += ' WHERE c.status = ?';
      params.push(status);
    }
    sql += ' ORDER BY CASE c.status WHEN "pending" THEN 0 WHEN "approved" THEN 1 ELSE 2 END, c.created_at DESC';
    const rows = db.prepare(sql).all(...params);
    res.json({ claims: rows });
  });

  router.post('/claims/:id/approve', requireRole('security', 'admin'), (req, res) => {
    const id = Number(req.params.id);
    const note = sanitizeText(req.body?.decision_note, 1000) || 'Claim verified against item details.';
    const claim = db
      .prepare('SELECT c.*, i.name as item_name FROM claims c JOIN items i ON i.id = c.found_item_id WHERE c.id = ?')
      .get(id) as Record<string, unknown> | undefined;
    if (!claim) return fieldError(res, 404, 'NOT_FOUND', 'Claim not found.');
    if (claim.status !== 'pending') {
      return fieldError(res, 409, 'INVALID_STATUS', 'Only pending claims can be approved.');
    }

    db.prepare(
      "UPDATE claims SET status = 'approved', decided_by = ?, decision_note = ?, decided_at = datetime('now') WHERE id = ?",
    ).run(req.user!.id, note, id);
    db.prepare("UPDATE items SET status = 'claimed', updated_at = datetime('now') WHERE id = ?").run(Number(claim.found_item_id));
    if (claim.lost_item_id) {
      db.prepare("UPDATE matches SET status = 'claimed' WHERE lost_id = ? AND found_id = ?").run(
        Number(claim.lost_item_id),
        Number(claim.found_item_id),
      );
    }

    db.prepare(
      "INSERT INTO notifications (user_id, type, title, body, link) VALUES (?, 'claim_approved', ?, ?, ?)",
    ).run(
      Number(claim.claimant_id),
      `Claim approved for "${claim.item_name}"`,
      'Your claim was verified by authorized staff. Please collect the item at the security desk with your ID.',
      '/app#/claims',
    );
    logAudit(db, req.user!.id, req.user!.role, 'CLAIM_APPROVED', 'claim', id, { note }, getClientIp(req));
    res.json({ ok: true });
  });

  router.post('/claims/:id/reject', requireRole('security', 'admin'), (req, res) => {
    const id = Number(req.params.id);
    const note = sanitizeText(req.body?.decision_note, 1000);
    if (note.length < 5) {
      return fieldError(res, 422, 'VALIDATION_ERROR', 'A rejection reason is required.', {
        decision_note: 'Enter a clear reason for rejecting this claim.',
      });
    }
    const claim = db
      .prepare('SELECT c.*, i.name as item_name FROM claims c JOIN items i ON i.id = c.found_item_id WHERE c.id = ?')
      .get(id) as Record<string, unknown> | undefined;
    if (!claim) return fieldError(res, 404, 'NOT_FOUND', 'Claim not found.');
    if (claim.status !== 'pending') {
      return fieldError(res, 409, 'INVALID_STATUS', 'Only pending claims can be rejected.');
    }

    db.prepare(
      "UPDATE claims SET status = 'rejected', decided_by = ?, decision_note = ?, decided_at = datetime('now') WHERE id = ?",
    ).run(req.user!.id, note, id);

    db.prepare(
      "INSERT INTO notifications (user_id, type, title, body, link) VALUES (?, 'claim_rejected', ?, ?, ?)",
    ).run(
      Number(claim.claimant_id),
      `Claim decision for "${claim.item_name}"`,
      `Your claim was not approved: ${note}`,
      '/app#/claims',
    );
    logAudit(db, req.user!.id, req.user!.role, 'CLAIM_REJECTED', 'claim', id, { note }, getClientIp(req));
    res.json({ ok: true });
  });

  router.post('/claims/:id/return', requireRole('security', 'admin'), (req, res) => {
    const id = Number(req.params.id);
    const handoverName = sanitizeText(req.body?.handover_name, 120);
    const handoverNote = sanitizeText(req.body?.handover_note, 500) || null;
    const idChecked = req.body?.id_checked ? 1 : 0;

    if (handoverName.length < 2) {
      return fieldError(res, 422, 'VALIDATION_ERROR', 'Collector name is required for handover.', {
        handover_name: 'Enter the full name of the person collecting the item.',
      });
    }
    const claim = db
      .prepare(
        `SELECT c.*, i.name as item_name, i.owner_id as finder_id
         FROM claims c JOIN items i ON i.id = c.found_item_id WHERE c.id = ?`,
      )
      .get(id) as Record<string, unknown> | undefined;
    if (!claim) return fieldError(res, 404, 'NOT_FOUND', 'Claim not found.');
    if (claim.status !== 'approved') {
      return fieldError(res, 409, 'INVALID_STATUS', 'Claim must be approved before marking as returned.');
    }

    db.prepare(
      "UPDATE claims SET status = 'returned', handover_name = ?, handover_note = ?, id_checked = ?, returned_at = datetime('now') WHERE id = ?",
    ).run(handoverName, handoverNote, idChecked, id);
    db.prepare("UPDATE items SET status = 'returned', updated_at = datetime('now') WHERE id = ?").run(Number(claim.found_item_id));
    if (claim.lost_item_id) {
      db.prepare("UPDATE items SET status = 'returned', updated_at = datetime('now') WHERE id = ?").run(Number(claim.lost_item_id));
    }

    const insertNotif = db.prepare(
      "INSERT INTO notifications (user_id, type, title, body, link) VALUES (?, 'item_returned', ?, ?, ?)",
    );
    insertNotif.run(
      Number(claim.claimant_id),
      `Item returned: "${claim.item_name}"`,
      `Handover recorded to ${handoverName}. Thank you for using Findwell.`,
      `/app#/item/${claim.found_item_id}`,
    );
    if (Number(claim.finder_id) !== Number(claim.claimant_id)) {
      insertNotif.run(
        Number(claim.finder_id),
        `Found item returned: "${claim.item_name}"`,
        'The item you reported was verified and returned to its claimant. Thanks for helping!',
        `/app#/item/${claim.found_item_id}`,
      );
    }

    logAudit(
      db,
      req.user!.id,
      req.user!.role,
      'ITEM_RETURNED',
      'claim',
      id,
      { handover_name: handoverName, id_checked: Boolean(idChecked) },
      getClientIp(req),
    );
    res.json({ ok: true });
  });

  // NOTIFICATIONS
  router.get('/notifications', requireAuth, (req, res) => {
    const unreadOnly = req.query.unread_only === 'true' || req.query.unread_only === '1';
    let sql = 'SELECT * FROM notifications WHERE user_id = ?';
    if (unreadOnly) sql += ' AND is_read = 0';
    sql += ' ORDER BY created_at DESC, id DESC LIMIT 100';
    const rows = db.prepare(sql).all(req.user!.id);
    res.json({ notifications: rows });
  });

  router.get('/notifications/unread-count', requireAuth, (req, res) => {
    const row = db
      .prepare('SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0')
      .get(req.user!.id) as { c: number };
    res.json({ count: row.c });
  });

  router.post('/notifications/:id/read', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(id, req.user!.id);
    res.json({ ok: true });
  });

  router.post('/notifications/read-all', requireAuth, (req, res) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
    res.json({ ok: true });
  });

  // ADMIN (admin only)
  router.get('/admin/stats', requireRole('admin'), (_req, res) => {
    // Opportunistic retention cleanup
    const settings = getMatchingSettings(db) as unknown as { notif_retention_days?: number };
    const retDays = Number(settings.notif_retention_days || process.env.NOTIF_RETENTION_DAYS || 90);
    db.prepare("DELETE FROM notifications WHERE created_at < datetime('now', ?)").run(`-${retDays} days`);

    const totals = {
      users: (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c,
      items: (db.prepare('SELECT COUNT(*) as c FROM items WHERE is_deleted = 0').get() as { c: number }).c,
      lost_active: (db.prepare("SELECT COUNT(*) as c FROM items WHERE type = 'lost' AND is_deleted = 0 AND status IN ('active','matched')").get() as { c: number }).c,
      found_active: (db.prepare("SELECT COUNT(*) as c FROM items WHERE type = 'found' AND is_deleted = 0 AND status IN ('active','matched')").get() as { c: number }).c,
      returned: (db.prepare("SELECT COUNT(*) as c FROM items WHERE is_deleted = 0 AND status = 'returned'").get() as { c: number }).c,
      pending_claims: (db.prepare("SELECT COUNT(*) as c FROM claims WHERE status = 'pending'").get() as { c: number }).c,
      open_flags: (db.prepare("SELECT COUNT(*) as c FROM flags WHERE status = 'open'").get() as { c: number }).c,
    };

    const byCategory = db
      .prepare('SELECT category, COUNT(*) as count FROM items WHERE is_deleted = 0 GROUP BY category')
      .all();

    const claimsFunnel = db
      .prepare('SELECT status, COUNT(*) as count FROM claims GROUP BY status')
      .all();

    const trend = db
      .prepare(
        `SELECT event_date as day,
         SUM(CASE WHEN type = 'lost' THEN 1 ELSE 0 END) as lost,
         SUM(CASE WHEN type = 'found' THEN 1 ELSE 0 END) as found
         FROM items WHERE is_deleted = 0 AND event_date >= date('now', '-14 days')
         GROUP BY event_date ORDER BY event_date ASC`,
      )
      .all();

    const cfgStatus = getNodeDbConfigStatus();
    res.json({
      demo_mode: !cfgStatus.configured,
      db_status: cfgStatus.db,
      db_reason: cfgStatus.reason || null,
      totals,
      by_category: byCategory,
      claims_funnel: claimsFunnel,
      trend,
    });
  });

  router.get('/admin/users', requireRole('admin'), (req, res) => {
    const q = sanitizeText(req.query.q, 100).toLowerCase();
    let sql = 'SELECT id, name, email, role, phone, department, is_active, created_at, last_login_at FROM users';
    const params: string[] = [];
    if (q) {
      sql += ' WHERE LOWER(name) LIKE ? OR LOWER(email) LIKE ? OR LOWER(COALESCE(department, "")) LIKE ?';
      params.push(`%${q}%`, `%${q}%`, `%${q}%`);
    }
    sql += ' ORDER BY id ASC';
    res.json({ users: db.prepare(sql).all(...params) });
  });

  router.post('/admin/users', requireRole('admin'), (req, res) => {
    const name = sanitizeText(req.body?.name, 120);
    const email = sanitizeText(req.body?.email, 190).toLowerCase();
    const role = sanitizeText(req.body?.role, 20);
    const department = sanitizeText(req.body?.department, 120) || null;
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    const fields: Record<string, string> = {};
    if (name.length < 2) fields.name = 'Name required.';
    if (!isValidEmail(email)) fields.email = 'Valid email required.';
    if (!['user', 'security', 'admin'].includes(role)) fields.role = 'Invalid role.';
    const pwdErr = validatePasswordPolicy(password);
    if (pwdErr) fields.password = pwdErr;
    if (Object.keys(fields).length > 0) {
      return fieldError(res, 422, 'VALIDATION_ERROR', 'Invalid staff details.', fields);
    }
    if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
      return fieldError(res, 409, 'DUPLICATE_EMAIL', 'Email already exists.', { email: 'Already registered.' });
    }

    const r = db
      .prepare('INSERT INTO users (name, email, password_hash, role, department) VALUES (?, ?, ?, ?, ?)')
      .run(name, email, hashPassword(password), role, department);
    const id = Number(r.lastInsertRowid);
    logAudit(db, req.user!.id, req.user!.role, 'ADMIN_USER_CREATED', 'user', id, { email, role }, getClientIp(req));
    res.status(201).json({
      user: db.prepare('SELECT id, name, email, role, department, is_active, created_at FROM users WHERE id = ?').get(id),
    });
  });

  router.patch('/admin/users/:id', requireRole('admin'), (req, res) => {
    const id = Number(req.params.id);
    const target = db.prepare('SELECT id, role, is_active FROM users WHERE id = ?').get(id) as
      | { id: number; role: string; is_active: number }
      | undefined;
    if (!target) return fieldError(res, 404, 'NOT_FOUND', 'User not found.');
    if (id === req.user!.id && req.body?.is_active === false) {
      return fieldError(res, 400, 'SELF_DEACTIVATE', 'You cannot deactivate your own admin account.');
    }

    const role = req.body?.role && ['user', 'security', 'admin'].includes(req.body.role) ? req.body.role : target.role;
    const isActive = req.body?.is_active !== undefined ? (req.body.is_active ? 1 : 0) : target.is_active;

    db.prepare('UPDATE users SET role = ?, is_active = ? WHERE id = ?').run(role, isActive, id);
    logAudit(db, req.user!.id, req.user!.role, 'ADMIN_USER_UPDATED', 'user', id, { role, is_active: isActive }, getClientIp(req));
    res.json({ ok: true });
  });

  router.post('/admin/users/:id/reset-password', requireRole('admin'), (req, res) => {
    const id = Number(req.params.id);
    const target = db.prepare('SELECT id, email FROM users WHERE id = ?').get(id) as { id: number; email: string } | undefined;
    if (!target) return fieldError(res, 404, 'NOT_FOUND', 'User not found.');

    const tempPassword = `Fw${crypto.randomBytes(4).toString('hex')}9`;
    db.prepare('UPDATE users SET password_hash = ?, failed_logins = 0, locked_until = NULL WHERE id = ?').run(
      hashPassword(tempPassword),
      id,
    );
    db.prepare("INSERT INTO notifications (user_id, type, title, body, link) VALUES (?, 'system', ?, ?, ?)").run(
      id,
      'Password reset by administrator',
      'An administrator issued a temporary password for your account. Please change it in Profile.',
      '/app#/profile',
    );
    logAudit(db, req.user!.id, req.user!.role, 'ADMIN_PASSWORD_RESET', 'user', id, {}, getClientIp(req));
    res.json({ temporary_password: tempPassword });
  });

  router.get('/admin/items', requireRole('admin'), (req, res) => {
    const status = sanitizeText(req.query.status, 20);
    let sql = `SELECT i.*, u.name as owner_name, u.email as owner_email,
               EXISTS(SELECT 1 FROM item_images im WHERE im.item_id = i.id) as has_image
               FROM items i JOIN users u ON u.id = i.owner_id`;
    const params: string[] = [];
    if (status && status !== 'all') {
      if (status === 'removed') {
        sql += " WHERE i.moderation_state = 'removed' OR i.is_deleted = 1";
      } else {
        sql += ' WHERE i.status = ? AND i.is_deleted = 0';
        params.push(status);
      }
    }
    sql += ' ORDER BY i.created_at DESC, i.id DESC LIMIT 200';
    res.json({ items: db.prepare(sql).all(...params) });
  });

  router.post('/admin/items/:id/moderate', requireRole('admin'), (req, res) => {
    const id = Number(req.params.id);
    const action = sanitizeText(req.body?.action, 20);
    const item = db.prepare('SELECT id, owner_id, name FROM items WHERE id = ?').get(id) as
      | { id: number; owner_id: number; name: string }
      | undefined;
    if (!item) return fieldError(res, 404, 'NOT_FOUND', 'Item not found.');

    if (action === 'remove') {
      db.prepare("UPDATE items SET moderation_state = 'removed', status = 'removed' WHERE id = ?").run(id);
      db.prepare("UPDATE flags SET status = 'actioned' WHERE item_id = ? AND status = 'open'").run(id);
      db.prepare("INSERT INTO notifications (user_id, type, title, body, link) VALUES (?, 'moderation', ?, ?, ?)").run(
        item.owner_id,
        `Report removed: "${item.name}"`,
        'Your report was removed during moderation review.',
        '/app#/mine',
      );
    } else if (action === 'restore') {
      db.prepare("UPDATE items SET moderation_state = 'ok', is_deleted = 0, status = 'active' WHERE id = ?").run(id);
    } else {
      return fieldError(res, 422, 'INVALID_ACTION', 'Action must be remove or restore.');
    }
    logAudit(db, req.user!.id, req.user!.role, `ADMIN_ITEM_${action.toUpperCase()}`, 'item', id, {}, getClientIp(req));
    res.json({ ok: true });
  });

  router.get('/admin/flags', requireRole('admin'), (_req, res) => {
    const rows = db
      .prepare(
        `SELECT f.*, i.name as item_name, i.type as item_type, i.moderation_state, u.name as reporter_name
         FROM flags f JOIN items i ON i.id = f.item_id JOIN users u ON u.id = f.reporter_id
         ORDER BY CASE f.status WHEN 'open' THEN 0 ELSE 1 END, f.created_at DESC`,
      )
      .all();
    res.json({ flags: rows });
  });

  router.post('/admin/flags/:id/resolve', requireRole('admin'), (req, res) => {
    const id = Number(req.params.id);
    const resolution = sanitizeText(req.body?.resolution, 20);
    const flag = db.prepare('SELECT * FROM flags WHERE id = ?').get(id) as { id: number; item_id: number } | undefined;
    if (!flag) return fieldError(res, 404, 'NOT_FOUND', 'Flag not found.');

    if (resolution === 'actioned') {
      db.prepare("UPDATE flags SET status = 'actioned' WHERE id = ?").run(id);
      db.prepare("UPDATE items SET moderation_state = 'removed', status = 'removed' WHERE id = ?").run(flag.item_id);
    } else {
      db.prepare("UPDATE flags SET status = 'dismissed' WHERE id = ?").run(id);
      db.prepare("UPDATE items SET moderation_state = 'ok' WHERE id = ? AND moderation_state = 'flagged'").run(flag.item_id);
    }
    logAudit(db, req.user!.id, req.user!.role, 'ADMIN_FLAG_RESOLVED', 'flag', id, { resolution }, getClientIp(req));
    res.json({ ok: true });
  });

  router.get('/admin/audit', requireRole('admin'), (req, res) => {
    const action = sanitizeText(req.query.action, 80);
    const format = sanitizeText(req.query.format, 10);
    let sql = `SELECT a.*, u.email as actor_email FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id`;
    const params: string[] = [];
    if (action) {
      sql += ' WHERE a.action LIKE ?';
      params.push(`%${action}%`);
    }
    sql += ' ORDER BY a.id DESC LIMIT 250';
    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;

    if (format === 'csv') {
      const headers = ['id', 'created_at', 'actor_email', 'actor_role', 'action', 'entity', 'entity_id', 'ip', 'meta'];
      const lines = [
        headers.join(','),
        ...rows.map((r) => headers.map((h) => escapeCsv(r[h])).join(',')),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="findwell-audit.csv"');
      return res.send(lines.join('\n'));
    }

    res.json({ logs: rows });
  });

  router.get('/admin/export', requireRole('admin'), (req, res) => {
    const kind = sanitizeText(req.query.kind, 20) || 'items';
    if (kind === 'claims') {
      const rows = db
        .prepare(
          `SELECT c.id, c.status, i.name as item_name, u.name as claimant_name, u.email as claimant_email, c.handover_name, c.created_at, c.returned_at
           FROM claims c JOIN items i ON i.id = c.found_item_id JOIN users u ON u.id = c.claimant_id ORDER BY c.id DESC`,
        )
        .all() as Array<Record<string, unknown>>;
      const headers = ['id', 'status', 'item_name', 'claimant_name', 'claimant_email', 'handover_name', 'created_at', 'returned_at'];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="findwell-claims.csv"');
      return res.send([headers.join(','), ...rows.map((r) => headers.map((h) => escapeCsv(r[h])).join(','))].join('\n'));
    }
    const rows = db
      .prepare(
        `SELECT i.id, i.type, i.name, i.category, i.location, i.event_date, i.status, u.email as owner_email, i.created_at
         FROM items i JOIN users u ON u.id = i.owner_id WHERE i.is_deleted = 0 ORDER BY i.id DESC`,
      )
      .all() as Array<Record<string, unknown>>;
    const headers = ['id', 'type', 'name', 'category', 'location', 'event_date', 'status', 'owner_email', 'created_at'];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="findwell-items.csv"');
    return res.send([headers.join(','), ...rows.map((r) => headers.map((h) => escapeCsv(r[h])).join(','))].join('\n'));
  });

  router.get('/admin/settings', requireRole('admin'), (_req, res) => {
    const row = db.prepare("SELECT value FROM settings WHERE key = 'matching'").get() as { value: string } | undefined;
    res.json({ settings: row ? JSON.parse(row.value) : getMatchingSettings(db) });
  });

  router.put('/admin/settings', requireRole('admin'), (req, res) => {
    const weights = req.body?.weights || {};
    const threshold = Number(req.body?.threshold ?? 55);
    const notifDays = Number(req.body?.notif_retention_days ?? 90);
    const clean = {
      weights: {
        category: Math.min(80, Math.max(0, Number(weights.category ?? 40))),
        name: Math.min(60, Math.max(0, Number(weights.name ?? 30))),
        description: Math.min(40, Math.max(0, Number(weights.description ?? 15))),
        location: Math.min(30, Math.max(0, Number(weights.location ?? 10))),
        date: Math.min(20, Math.max(0, Number(weights.date ?? 5))),
      },
      threshold: Math.min(95, Math.max(20, Number.isFinite(threshold) ? threshold : 55)),
      notif_retention_days: Math.min(365, Math.max(7, Number.isFinite(notifDays) ? notifDays : 90)),
    };
    db.prepare(
      "INSERT INTO settings (key, value) VALUES ('matching', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ).run(JSON.stringify(clean));
    logAudit(db, req.user!.id, req.user!.role, 'ADMIN_SETTINGS_UPDATED', 'settings', null, clean, getClientIp(req));
    res.json({ settings: clean });
  });

  router.post('/admin/demo/reset', requireRole('admin'), (req, res) => {
    resetAndSeedDemo(db);
    logAudit(db, req.user!.id, req.user!.role, 'ADMIN_DEMO_RESET', 'system', null, {}, getClientIp(req));
    res.json({ ok: true });
  });

  return router;
}
