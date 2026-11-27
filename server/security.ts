import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { Request, Response, NextFunction } from 'express';
import type { DatabaseSync } from 'node:sqlite';

const EPHEMERAL_JWT_SECRET = crypto.randomBytes(48).toString('hex');

export function getJwtSecret(): string {
  return process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16
    ? process.env.JWT_SECRET.trim()
    : EPHEMERAL_JWT_SECRET;
}

export const COOKIE_NAME = 'findwell_session';

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, 12);
}

export function verifyPassword(password: string, hash: string): boolean {
  return bcrypt.compareSync(password, hash);
}

export function validatePasswordPolicy(password: string): string | null {
  if (typeof password !== 'string' || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (password.length > 128) {
    return 'Password must be at most 128 characters.';
  }
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must include at least one letter and one number.';
  }
  return null;
}

export function sanitizeText(value: unknown, maxLen = 2000): string {
  if (typeof value !== 'string') return '';
  // Strip ASCII control chars except newline/tab
  const cleaned = value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').trim();
  return cleaned.slice(0, maxLen);
}

export function signJwt(payload: Record<string, unknown>, expiresInMinutes: number): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const body = Buffer.from(
    JSON.stringify({ ...payload, iat: now, exp: now + expiresInMinutes * 60 }),
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getJwtSecret())
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${sig}`;
}

export function verifyJwt(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expected = crypto
      .createHmac('sha256', getJwtSecret())
      .update(`${header}.${body}`)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Record<string, unknown>;
    if (typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function isHttpsRequest(req: Request): boolean {
  const xfProto = req.headers['x-forwarded-proto'];
  if (typeof xfProto === 'string' && xfProto.split(',')[0].trim() === 'https') return true;
  if (req.secure) return true;
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.startsWith('https://')) return true;
  const referer = req.headers.referer;
  if (typeof referer === 'string' && referer.startsWith('https://')) return true;
  return false;
}

export function setSessionCookie(req: Request, res: Response, token: string, minutes: number): void {
  const https = isHttpsRequest(req) || process.env.NODE_ENV === 'production';
  const maxAge = minutes * 60;
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAge}`,
  ];
  if (https) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const https = isHttpsRequest(req) || process.env.NODE_ENV === 'production';
  const parts = [`${COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (https) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: 'user' | 'security' | 'admin';
  phone: string | null;
  department: string | null;
  is_active: number;
  created_at: string;
  last_login_at: string | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function extractUserFromRequest(db: DatabaseSync, req: Request): AuthUser | null {
  let token = '';
  if (req.cookies && typeof req.cookies[COOKIE_NAME] === 'string') {
    token = req.cookies[COOKIE_NAME];
  } else if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    token = req.headers.authorization.slice(7).trim();
  }
  if (!token) return null;
  const claims = verifyJwt(token);
  if (!claims || typeof claims.sub !== 'number') return null;

  const user = db
    .prepare(
      'SELECT id, name, email, role, phone, department, is_active, created_at, last_login_at FROM users WHERE id = ?',
    )
    .get(claims.sub) as AuthUser | undefined;
  if (!user || !user.is_active) return null;
  return user;
}

export function attachAuth(db: DatabaseSync) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const user = extractUserFromRequest(db, req);
    if (user) req.user = user;
    next();
  };
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({
      error: { code: 'UNAUTHORIZED', message: 'Authentication required.', fields: {} },
    });
    return;
  }
  next();
}

export function requireRole(...roles: Array<'user' | 'security' | 'admin'>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        error: { code: 'UNAUTHORIZED', message: 'Authentication required.', fields: {} },
      });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Insufficient permissions for this action.', fields: {} },
      });
      return;
    }
    next();
  };
}

export function csrfProtection(req: Request, res: Response, next: NextFunction): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }
  const ct = (req.headers['content-type'] || '').toLowerCase();
  const xrw = req.headers['x-requested-with'];
  if (!ct.includes('application/json') && xrw !== 'fetch') {
    res.status(403).json({
      error: { code: 'CSRF_BLOCKED', message: 'Missing required request header.', fields: {} },
    });
    return;
  }
  const origin = req.headers.origin;
  const allowedHosts = new Set<string>();
  const xfHost = req.headers['x-forwarded-host'];
  if (typeof xfHost === 'string') {
    for (const h of xfHost.split(',')) {
      const trimmed = h.trim();
      if (trimmed) allowedHosts.add(trimmed);
    }
  }
  if (typeof req.headers.host === 'string' && req.headers.host.trim()) {
    allowedHosts.add(req.headers.host.trim());
  }
  const appUrl = (process.env.APP_URL || '').trim();
  if (appUrl && !appUrl.includes('MY_APP_URL')) {
    try {
      allowedHosts.add(new URL(appUrl).host);
    } catch {
      // ignore invalid APP_URL
    }
  }

  if (origin && allowedHosts.size > 0) {
    try {
      const originHost = new URL(origin).host;
      const hostHeader = (req.headers.host || '').toString().trim();
      const isLoopbackProxy = /^(127\.0\.0\.1|localhost|0\.0\.0\.0)(:\d+)?$/i.test(hostHeader);
      const isHostedPreviewOrigin = /\.(run\.app|vercel\.app)$/i.test(originHost);
      if (!allowedHosts.has(originHost) && !(isLoopbackProxy && isHostedPreviewOrigin && xrw === 'fetch')) {
        res.status(403).json({
          error: { code: 'ORIGIN_MISMATCH', message: 'Cross-origin request rejected.', fields: {} },
        });
        return;
      }
    } catch {
      res.status(403).json({
        error: { code: 'INVALID_ORIGIN', message: 'Invalid Origin header.', fields: {} },
      });
      return;
    }
  }
  next();
}

const rateBuckets = new Map<string, number[]>();

export function rateLimit(bucketName: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = getClientIp(req);
    const key = `${bucketName}:${ip}`;
    const now = Date.now();
    const list = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (list.length >= maxRequests) {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please wait a moment and try again.',
          fields: {},
        },
      });
      return;
    }
    list.push(now);
    rateBuckets.set(key, list);
    next();
  };
}

export function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.length > 0) {
    return xff.split(',')[0].trim().slice(0, 64);
  }
  return (req.ip || 'unknown').slice(0, 64);
}

export function validateImageMagicBytes(buf: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export function logAudit(
  db: DatabaseSync,
  actorId: number | null,
  actorRole: string,
  action: string,
  entity: string,
  entityId: number | null,
  meta: Record<string, unknown> = {},
  ip = 'unknown',
): void {
  db.prepare(
    'INSERT INTO audit_logs (actor_id, actor_role, action, entity, entity_id, meta, ip) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(actorId, actorRole, action, entity, entityId, JSON.stringify(meta), ip);
}

export function securityHeaders(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  if (isHttpsRequest(req)) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: blob:; media-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; script-src 'self' 'unsafe-inline'; font-src 'self' https://fonts.gstatic.com; connect-src 'self'",
  );
  next();
}
