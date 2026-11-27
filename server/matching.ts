import type { DatabaseSync } from 'node:sqlite';

export interface MatchingSettings {
  weights: {
    category: number;
    name: number;
    description: number;
    location: number;
    date: number;
  };
  threshold: number;
}

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'in', 'on', 'at', 'of', 'for', 'to', 'with', 'and', 'or',
  'my', 'lost', 'found', 'item', 'near', 'around', 'by', 'from', 'it', 'was', 'this',
]);

function tokenize(text: string): Set<string> {
  const cleaned = text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ');
  const tokens = cleaned.split(/\s+/).filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
  return new Set(tokens);
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) {
    if (b.has(t)) inter++;
  }
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

export function getMatchingSettings(db: DatabaseSync): MatchingSettings {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'matching'").get() as
    | { value: string }
    | undefined;
  const defaultThreshold = Number(process.env.MATCH_THRESHOLD || 55);
  const defaults: MatchingSettings = {
    weights: { category: 40, name: 30, description: 15, location: 10, date: 5 },
    threshold: Number.isFinite(defaultThreshold) ? defaultThreshold : 55,
  };
  if (!row) return defaults;
  try {
    const parsed = JSON.parse(row.value);
    return {
      weights: { ...defaults.weights, ...(parsed.weights || {}) },
      threshold: typeof parsed.threshold === 'number' ? parsed.threshold : defaults.threshold,
    };
  } catch {
    return defaults;
  }
}

interface ItemRow {
  id: number;
  type: 'lost' | 'found';
  name: string;
  category: string;
  description: string;
  event_date: string;
  location: string;
  owner_id: number;
  status: string;
}

export function computePairScore(
  lost: ItemRow,
  found: ItemRow,
  settings: MatchingSettings,
): { score: number; reasons: string[] } {
  const { weights } = settings;
  if (lost.category !== found.category) {
    return { score: 0, reasons: [] };
  }

  let score = weights.category;
  const reasons: string[] = [`Same category: ${lost.category}`];

  const lostName = tokenize(lost.name);
  const foundName = tokenize(found.name);
  const nameJac = jaccard(lostName, foundName);
  const namePts = Math.round(nameJac * weights.name);
  if (namePts > 0) {
    score += namePts;
    const shared = [...lostName].filter((t) => foundName.has(t));
    reasons.push(`Matching title words: ${shared.slice(0, 4).join(', ')}`);
  }

  const lostDesc = tokenize(`${lost.name} ${lost.description}`);
  const foundDesc = tokenize(`${found.name} ${found.description}`);
  const descJac = jaccard(lostDesc, foundDesc);
  const descPts = Math.min(weights.description, Math.round(descJac * weights.description * 1.8));
  if (descPts > 0) {
    score += descPts;
    const shared = [...lostDesc].filter((t) => foundDesc.has(t));
    if (shared.length > 0) {
      reasons.push(`Shared details: ${shared.slice(0, 5).join(', ')}`);
    }
  }

  const locA = lost.location.toLowerCase().trim();
  const locB = found.location.toLowerCase().trim();
  if (locA === locB) {
    score += weights.location;
    reasons.push(`Exact location: ${found.location}`);
  } else {
    const locTokA = tokenize(locA);
    const locTokB = tokenize(locB);
    const sharedLoc = [...locTokA].filter((t) => locTokB.has(t));
    if (sharedLoc.length > 0 || locA.includes(locB) || locB.includes(locA)) {
      score += Math.round(weights.location * 0.5);
      reasons.push(`Same campus area: ${found.location}`);
    }
  }

  const lostTime = new Date(lost.event_date).getTime();
  const foundTime = new Date(found.event_date).getTime();
  if (!Number.isNaN(lostTime) && !Number.isNaN(foundTime)) {
    const diffDays = Math.round((foundTime - lostTime) / 86400000);
    if (diffDays >= 0 && diffDays <= 3) {
      score += weights.date;
      reasons.push('Found within 3 days of loss');
    } else if (diffDays > 3 && diffDays <= 14) {
      score += Math.max(1, Math.round(weights.date * 0.6));
      reasons.push('Found within 14 days of loss');
    }
  }

  return { score: Math.min(100, score), reasons };
}

export function runMatchingForItem(db: DatabaseSync, itemId: number, suppressNotifs = false): number {
  const item = db
    .prepare(
      "SELECT id, type, name, category, description, event_date, location, owner_id, status FROM items WHERE id = ? AND is_deleted = 0 AND moderation_state != 'removed' AND status IN ('active', 'matched')",
    )
    .get(itemId) as ItemRow | undefined;
  if (!item) return 0;

  const oppositeType = item.type === 'lost' ? 'found' : 'lost';
  const candidates = db
    .prepare(
      `SELECT id, type, name, category, description, event_date, location, owner_id, status
       FROM items
       WHERE type = ? AND category = ? AND owner_id != ? AND is_deleted = 0
         AND moderation_state != 'removed' AND status IN ('active', 'matched')
         AND ABS(julianday(event_date) - julianday(?)) <= 45`,
    )
    .all(oppositeType, item.category, item.owner_id, item.event_date) as unknown as ItemRow[];

  const settings = getMatchingSettings(db);
  let createdCount = 0;

  for (const cand of candidates) {
    const lost = item.type === 'lost' ? item : cand;
    const found = item.type === 'found' ? item : cand;
    const { score, reasons } = computePairScore(lost, found, settings);

    if (score >= settings.threshold) {
      const existing = db
        .prepare('SELECT id, status FROM matches WHERE lost_id = ? AND found_id = ?')
        .get(lost.id, found.id) as { id: number; status: string } | undefined;

      if (!existing) {
        db.prepare(
          'INSERT INTO matches (lost_id, found_id, score, reasons, status) VALUES (?, ?, ?, ?, ?)',
        ).run(lost.id, found.id, score, JSON.stringify(reasons), 'suggested');
        createdCount++;

        if (lost.status === 'active') {
          db.prepare("UPDATE items SET status = 'matched' WHERE id = ?").run(lost.id);
        }

        if (!suppressNotifs) {
          db.prepare(
            `INSERT INTO notifications (user_id, type, title, body, link)
             VALUES (?, 'match', ?, ?, ?)`,
          ).run(
            lost.owner_id,
            `Possible match for "${lost.name}"`,
            `A found report "${found.name}" at ${found.location} scored ${score}% similarity. Staff verify ownership before handover.`,
            `/app#/item/${lost.id}`,
          );
        }
      } else if (existing.status === 'suggested') {
        db.prepare('UPDATE matches SET score = ?, reasons = ? WHERE id = ?').run(
          score,
          JSON.stringify(reasons),
          existing.id,
        );
      }
    }
  }
  return createdCount;
}
