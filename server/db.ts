import zlib from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './security.ts';
import { runMatchingForItem } from './matching.ts';

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function createPastelGradientPng(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number,
  width = 320,
  height = 240,
): Buffer {
  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 3);
    raw[rowStart] = 0; // filter none
    const ty = y / Math.max(1, height - 1);
    for (let x = 0; x < width; x++) {
      const tx = x / Math.max(1, width - 1);
      const t = Math.min(1, Math.max(0, tx * 0.45 + ty * 0.55));
      const idx = rowStart + 1 + x * 3;
      raw[idx] = Math.round(r1 + (r2 - r1) * t);
      raw[idx + 1] = Math.round(g1 + (g2 - g1) * t);
      raw[idx + 2] = Math.round(b1 + (b2 - b1) * t);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

let dbInstance: DatabaseSync | null = null;

export interface NodeDbStatus {
  configured: boolean;
  db: 'sqlite-demo' | 'mysql' | 'error';
  reason?: string;
}

export function getNodeDbConfigStatus(): NodeDbStatus {
  const rawUrl = (process.env.DATABASE_URL || '').trim();
  const dbHost = (process.env.DB_HOST || '').trim();
  const hasExternalConfig = Boolean((rawUrl && !rawUrl.toLowerCase().startsWith('sqlite')) || dbHost);
  if (!hasExternalConfig) {
    return { configured: false, db: 'sqlite-demo' };
  }
  return {
    configured: true,
    db: 'error',
    reason: 'mysql configured for FastAPI/Vercel runtime',
  };
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  const dbPath = process.env.SQLITE_PATH || '/tmp/findwell.db';
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  initSchema(db);
  if (process.env.SEED_DEMO !== 'false') {
    seedDatabaseIfEmpty(db);
  }
  dbInstance = db;
  return db;
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','security','admin')),
      phone TEXT,
      department TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      failed_logins INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_login_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL CHECK (type IN ('lost','found')),
      name TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('Electronics','Documents','Accessories','Others')),
      description TEXT NOT NULL,
      event_date TEXT NOT NULL,
      location TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','matched','claimed','returned','closed','removed')),
      owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      hidden_details TEXT,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      moderation_state TEXT NOT NULL DEFAULT 'ok' CHECK (moderation_state IN ('ok','flagged','removed')),
      idempotency_key TEXT UNIQUE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_items_type_status_del ON items(type, status, is_deleted);
    CREATE INDEX IF NOT EXISTS idx_items_category ON items(category);
    CREATE INDEX IF NOT EXISTS idx_items_event_date ON items(event_date);
    CREATE INDEX IF NOT EXISTS idx_items_location ON items(location);
    CREATE INDEX IF NOT EXISTS idx_items_owner ON items(owner_id);

    CREATE TABLE IF NOT EXISTS item_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL UNIQUE REFERENCES items(id) ON DELETE CASCADE,
      mime TEXT NOT NULL,
      bytes BLOB NOT NULL,
      width INTEGER NOT NULL DEFAULT 0,
      height INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lost_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      found_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      score INTEGER NOT NULL,
      reasons TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'suggested' CHECK (status IN ('suggested','dismissed','claimed')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(lost_id, found_id)
    );

    CREATE TABLE IF NOT EXISTS claims (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      found_item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      claimant_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      lost_item_id INTEGER REFERENCES items(id) ON DELETE SET NULL,
      identifying_info TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled','returned')),
      decided_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      decision_note TEXT,
      decided_at TEXT,
      handover_name TEXT,
      handover_note TEXT,
      id_checked INTEGER NOT NULL DEFAULT 0,
      returned_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_claims_found ON claims(found_item_id);
    CREATE INDEX IF NOT EXISTS idx_claims_claimant ON claims(claimant_id);
    CREATE INDEX IF NOT EXISTS idx_claims_status ON claims(status);
    CREATE UNIQUE INDEX IF NOT EXISTS uq_claims_pending ON claims(found_item_id, claimant_id) WHERE status = 'pending';

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK (type IN ('match','claim_submitted','claim_approved','claim_rejected','item_returned','moderation','system')),
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      link TEXT NOT NULL DEFAULT '/app#/notifications',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_notif_user_read_date ON notifications(user_id, is_read, created_at);

    CREATE TABLE IF NOT EXISTS flags (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','dismissed','actioned')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id INTEGER,
      actor_role TEXT NOT NULL DEFAULT 'anonymous',
      action TEXT NOT NULL,
      entity TEXT NOT NULL,
      entity_id INTEGER,
      meta TEXT,
      ip TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
}

function daysAgoIso(days: number): string {
  const d = new Date(Date.now() - days * 86400000);
  return d.toISOString().slice(0, 10);
}

export function resetAndSeedDemo(db: DatabaseSync): void {
  db.exec(`
    DELETE FROM audit_logs;
    DELETE FROM flags;
    DELETE FROM notifications;
    DELETE FROM claims;
    DELETE FROM matches;
    DELETE FROM item_images;
    DELETE FROM items;
    DELETE FROM users;
    DELETE FROM settings;
  `);
  seedDatabaseIfEmpty(db);
}

export function seedDatabaseIfEmpty(db: DatabaseSync): void {
  const countRow = db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number };
  if (countRow.c > 0) return;

  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@medicaps.ac.in').toLowerCase();
  const adminPwd = process.env.ADMIN_PASSWORD || 'Findwell@123';
  const adminHash = hashPassword(adminPwd);
  const demoHash = adminPwd === 'Findwell@123' ? adminHash : hashPassword('Findwell@123');

  const insertUser = db.prepare(
    'INSERT INTO users (name, email, password_hash, role, phone, department) VALUES (?, ?, ?, ?, ?, ?)',
  );
  insertUser.run('Campus Administrator', adminEmail, adminHash, 'admin', '+91 731 4259500', 'Administration');
  insertUser.run('Rakesh Sharma (Security)', 'security@medicaps.ac.in', demoHash, 'security', '+91 731 4259512', 'Campus Security');
  insertUser.run('Kushagra Gaikwad', 'kushagra@medicaps.ac.in', demoHash, 'user', '+91 98260 11223', 'B.Tech CSE (5J)');
  insertUser.run('Love Pandey', 'love@medicaps.ac.in', demoHash, 'user', '+91 98260 44556', 'B.Tech CSE (5J)');
  insertUser.run('Kunal Yadav', 'kunal@medicaps.ac.in', demoHash, 'user', '+91 98260 77889', 'B.Tech CSE (5J)');

  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run(
    'matching',
    JSON.stringify({
      weights: { category: 40, name: 30, description: 15, location: 10, date: 5 },
      threshold: Number(process.env.MATCH_THRESHOLD || 55),
      notif_retention_days: Number(process.env.NOTIF_RETENTION_DAYS || 90),
    }),
  );

  // 28 realistic campus items
  const seedItems: Array<{
    type: 'lost' | 'found';
    name: string;
    category: 'Electronics' | 'Documents' | 'Accessories' | 'Others';
    description: string;
    daysAgo: number;
    location: string;
    status: 'active' | 'matched' | 'claimed' | 'returned';
    ownerId: number;
    hidden?: string | null;
    color?: [number, number, number, number, number, number];
  }> = [
    { type: 'lost', name: 'Black Leather Wallet', category: 'Accessories', description: 'Bifold black leather wallet with silver zipper pocket and Medicaps metro card inside.', daysAgo: 2, location: 'Library', status: 'active', ownerId: 3, color: [239, 206, 190, 221, 173, 149] },
    { type: 'found', name: 'Black Leather Wallet with Cards', category: 'Accessories', description: 'Found near second floor reading desk in Central Library, dark bifold leather.', daysAgo: 1, location: 'Library', status: 'active', ownerId: 4, hidden: 'Contains SBI debit card ending 4491 and a folded receipt from BookMart.', color: [221, 173, 149, 192, 201, 217] },
    { type: 'lost', name: 'Silver MacBook Air Charger 65W', category: 'Electronics', description: 'White Apple USB-C power adapter with braided cable and blue sticker on side.', daysAgo: 3, location: 'Seminar Hall', status: 'active', ownerId: 4 },
    { type: 'found', name: 'USB-C Laptop Charger 65W', category: 'Electronics', description: 'White laptop adapter left near podium in Seminar Hall 2 with coiled white cord.', daysAgo: 2, location: 'Seminar Hall', status: 'active', ownerId: 5, hidden: 'Has small blue star sticker on bottom edge and faint initials LP.' },
    { type: 'found', name: 'Medicaps Student ID Card', category: 'Documents', description: 'Lanyard with blue strap and plastic holder, found outside Block A ground floor.', daysAgo: 1, location: 'Block A', status: 'active', ownerId: 2, hidden: 'Enrollment EN24CS3010577, 5th semester CSE.', color: [192, 201, 217, 186, 217, 230] },
    { type: 'lost', name: 'Peach Silicone Earbuds Case', category: 'Electronics', description: 'Wireless earbuds inside matte peach charging case, slightly scratched lid.', daysAgo: 4, location: 'Gym', status: 'active', ownerId: 5, color: [186, 217, 230, 239, 206, 190] },
    { type: 'found', name: 'Earbuds in Pastel Case', category: 'Electronics', description: 'Found near treadmill rack inside campus Gym.', daysAgo: 3, location: 'Gym', status: 'active', ownerId: 3, hidden: 'Right earbud has a tiny ink dot near the stem.' },
    { type: 'found', name: 'Bunch of Hostel Keys', category: 'Accessories', description: 'Three brass keys on a pearl-white key ring with small round brass tag.', daysAgo: 1, location: 'Cafeteria', status: 'active', ownerId: 4, hidden: 'Tag engraved with Room B-214.' },
    { type: 'lost', name: 'Room Keys with Brass Ring', category: 'Accessories', description: 'Three keys on white keyring lost around Cafeteria outdoor tables.', daysAgo: 2, location: 'Cafeteria', status: 'active', ownerId: 5 },
    { type: 'found', name: 'iPhone 14 in Peach Case', category: 'Electronics', description: 'Smartphone in matte peach silicone case, screen locked.', daysAgo: 0, location: 'Auditorium', status: 'active', ownerId: 2, hidden: 'Lock screen wallpaper shows sunset mountains and a dog.', color: [239, 206, 190, 176, 174, 198] },
    { type: 'lost', name: 'Spiral Bound DSA Notebook', category: 'Documents', description: 'Mint green spiral notebook with handwritten algorithms notes and black gel pen.', daysAgo: 5, location: 'Block B', status: 'active', ownerId: 3 },
    { type: 'found', name: 'Mint Spiral Notebook', category: 'Documents', description: 'Left on bench 4 in Block B room 204 after morning lecture.', daysAgo: 4, location: 'Block B', status: 'active', ownerId: 4, hidden: 'First page has "Section 5J — Data Structures" written in blue ink.' },
    { type: 'found', name: 'Sand Analog Wristwatch', category: 'Accessories', description: 'Round dial analog watch with sand-beige leather strap.', daysAgo: 3, location: 'Sports Ground', status: 'claimed', ownerId: 2, hidden: 'Back casing engraved "2024".' },
    { type: 'lost', name: 'Analog Watch Sand Strap', category: 'Accessories', description: 'Lost near basketball court bleachers during evening practice.', daysAgo: 4, location: 'Sports Ground', status: 'active', ownerId: 3 },
    { type: 'found', name: 'Folded Navy Umbrella', category: 'Others', description: 'Compact foldable umbrella with wooden handle left at Main Gate security booth.', daysAgo: 2, location: 'Main Gate', status: 'active', ownerId: 2, hidden: 'Velcro strap has a small repaired stitch.' },
    { type: 'lost', name: 'Navy Compact Umbrella', category: 'Others', description: 'Dropped near Main Gate bus turnaround during rain.', daysAgo: 3, location: 'Main Gate', status: 'active', ownerId: 4 },
    { type: 'found', name: 'Lavender Campus Backpack', category: 'Accessories', description: 'Medium lavender backpack with tan front pocket, found at Block C stairs.', daysAgo: 6, location: 'Block C', status: 'returned', ownerId: 2, hidden: 'Contains a scientific calculator and spare glasses case.', color: [176, 174, 198, 239, 206, 190] },
    { type: 'lost', name: 'Lavender Backpack with Calculator', category: 'Accessories', description: 'Left outside Block C lab after practical exam.', daysAgo: 7, location: 'Block C', status: 'returned', ownerId: 3 },
    { type: 'found', name: 'Rolled Merit Certificate Tube', category: 'Documents', description: 'Certificate rolled with peach ribbon left outside Admin Office counter.', daysAgo: 1, location: 'Admin Office', status: 'active', ownerId: 2, hidden: 'Issued for Hackathon Runner-Up 2026.' },
    { type: 'lost', name: 'Hackathon Certificate Scroll', category: 'Documents', description: 'Rolled certificate tied with peach ribbon near Admin Office.', daysAgo: 2, location: 'Admin Office', status: 'active', ownerId: 5 },
    { type: 'found', name: 'Silver Dell Latitude Laptop', category: 'Electronics', description: '14-inch silver laptop left in Auditorium green room.', daysAgo: 2, location: 'Auditorium', status: 'active', ownerId: 2, hidden: 'Sticker of Medicaps Coding Club on palm rest.' },
    { type: 'lost', name: 'Casio Scientific Calculator', category: 'Electronics', description: 'Black fx-991EX calculator with slid-on cover.', daysAgo: 5, location: 'Block A', status: 'active', ownerId: 4 },
    { type: 'found', name: 'Stainless Steel Water Bottle', category: 'Others', description: 'Matte slate 1L insulated bottle with dent near base.', daysAgo: 4, location: 'Hostel Lobby', status: 'active', ownerId: 5, hidden: 'Cap has a yellow silicone loop.' },
    { type: 'lost', name: 'Prescription Eyeglasses in Case', category: 'Others', description: 'Tortoiseshell frame glasses inside hard grey felt case.', daysAgo: 3, location: 'Bus Stop', status: 'active', ownerId: 3 },
    { type: 'found', name: 'USB Flash Drive 64GB', category: 'Electronics', description: 'Silver SanDisk metal pendrive found plugged into Library PC 12.', daysAgo: 1, location: 'Library', status: 'active', ownerId: 2, hidden: 'Contains folder named "DBMS_Project_5J".' },
    { type: 'lost', name: 'Lab Coat Size M', category: 'Others', description: 'White cotton lab coat with pocket embroidery.', daysAgo: 8, location: 'Block C', status: 'active', ownerId: 5 },
    { type: 'found', name: 'Black Smart Fitness Band', category: 'Electronics', description: 'Black silicone strap fitness tracker found near Sports Ground track.', daysAgo: 2, location: 'Sports Ground', status: 'active', ownerId: 4, hidden: 'Watch face displays digital step counter in mint green.' },
    { type: 'lost', name: 'Bus Pass Holder Clear', category: 'Documents', description: 'Transparent sleeve with Medicaps Bus Route 7 pass.', daysAgo: 1, location: 'Bus Stop', status: 'active', ownerId: 3 },
  ];

  const insertItem = db.prepare(
    `INSERT INTO items (type, name, category, description, event_date, location, status, owner_id, hidden_details)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertImg = db.prepare('INSERT INTO item_images (item_id, mime, bytes, width, height) VALUES (?, ?, ?, ?, ?)');

  const itemIds: number[] = [];
  for (const s of seedItems) {
    const res = insertItem.run(
      s.type,
      s.name,
      s.category,
      s.description,
      daysAgoIso(s.daysAgo),
      s.location,
      s.status,
      s.ownerId,
      s.hidden || null,
    );
    const id = Number(res.lastInsertRowid);
    itemIds.push(id);
    if (s.color) {
      const png = createPastelGradientPng(...s.color);
      insertImg.run(id, 'image/png', png, 320, 240);
    }
  }

  // Run rule-based matching across seeded active items
  for (const id of itemIds) {
    runMatchingForItem(db, id, true);
  }

  // Seed claims in pending, approved, rejected, returned states
  const insertClaim = db.prepare(
    `INSERT INTO claims (found_item_id, claimant_id, lost_item_id, identifying_info, status, decided_by, decision_note, decided_at, handover_name, handover_note, id_checked, returned_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  // Pending claim on Wallet (item 2) by Kushagra (user 3)
  insertClaim.run(
    itemIds[1],
    3,
    itemIds[0],
    'Black bifold wallet containing my SBI debit card ending in 4491 and a receipt from BookMart.',
    'pending',
    null,
    null,
    null,
    null,
    null,
    0,
    null,
  );
  // Approved claim on Sand Watch (item 13) by Kushagra (user 3)
  insertClaim.run(
    itemIds[12],
    3,
    itemIds[13],
    'Sand-beige leather strap watch with 2024 engraved on the back stainless plate.',
    'approved',
    2,
    'Verified engraving matches hidden detail. Ready for desk collection.',
    new Date().toISOString(),
    null,
    null,
    0,
    null,
  );
  // Rejected claim on Keys (item 8) by Love (user 4 -> wait user 3 claiming)
  insertClaim.run(
    itemIds[7],
    3,
    null,
    'I think those are my bike keys from Block A.',
    'rejected',
    2,
    'Description does not match hostel key engraving on tag.',
    new Date(Date.now() - 86400000).toISOString(),
    null,
    null,
    0,
    null,
  );
  // Returned claim on Lavender Backpack (item 17)
  insertClaim.run(
    itemIds[16],
    3,
    itemIds[17],
    'Lavender backpack with tan front pouch, Casio calculator and grey glasses case inside.',
    'returned',
    2,
    'Contents verified in person.',
    new Date(Date.now() - 172800000).toISOString(),
    'Kushagra Gaikwad',
    'Student ID EN24CS3010577 verified at Security Desk.',
    1,
    new Date(Date.now() - 150000000).toISOString(),
  );

  // Notifications
  const insertNotif = db.prepare(
    'INSERT INTO notifications (user_id, type, title, body, link, is_read) VALUES (?, ?, ?, ?, ?, ?)',
  );
  insertNotif.run(
    3,
    'match',
    'Possible match for "Black Leather Wallet"',
    'A found report "Black Leather Wallet with Cards" at Library matches your item. Staff verify ownership before handover.',
    `/app#/item/${itemIds[0]}`,
    0,
  );
  insertNotif.run(
    3,
    'claim_approved',
    'Claim approved for "Sand Analog Wristwatch"',
    'Your claim was verified by Campus Security. Please bring your ID card to the security desk for collection.',
    '/app#/claims',
    0,
  );
  insertNotif.run(
    3,
    'item_returned',
    'Item marked returned: "Lavender Campus Backpack"',
    'Handover recorded to Kushagra Gaikwad. Thank you for using Findwell.',
    `/app#/item/${itemIds[16]}`,
    1,
  );
  insertNotif.run(
    2,
    'claim_submitted',
    'New pending claim to review',
    'A student submitted a claim for "Black Leather Wallet with Cards".',
    '/app#/staff/claims',
    0,
  );

  // Flag example
  db.prepare('INSERT INTO flags (item_id, reporter_id, reason, status) VALUES (?, ?, ?, ?)').run(
    itemIds[25],
    4,
    'Duplicate listing — please confirm department name.',
    'open',
  );

  // Audit entries
  const insertAudit = db.prepare(
    'INSERT INTO audit_logs (actor_id, actor_role, action, entity, entity_id, meta, ip) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  insertAudit.run(1, 'admin', 'SYSTEM_SEED', 'system', null, JSON.stringify({ items: itemIds.length }), '127.0.0.1');
  insertAudit.run(2, 'security', 'CLAIM_APPROVED', 'claim', 2, JSON.stringify({ item: 'Sand Analog Wristwatch' }), '127.0.0.1');
  insertAudit.run(2, 'security', 'ITEM_RETURNED', 'claim', 4, JSON.stringify({ collector: 'Kushagra Gaikwad' }), '127.0.0.1');
}
