import 'server-only';
import { q, q1 } from './db';
import { id } from './ids';
import type { Tally } from './outcome';

/**
 * Shareable privacy score (/score/<token>). The token is random (lib/ids.ts), not derived from the scan id, and maps to a
 * snapshot of numbers only. The scan id stays server-side: it is never selected for the public page.
 */

const TOKEN_LEN = 16;
/** lib/ids.ts alphabet: a–z without l, digits 2–9. */
const TOKEN_RE = new RegExp(`^[a-km-z2-9]{${TOKEN_LEN}}$`);
export const isShareToken = (t: unknown): t is string => typeof t === 'string' && TOKEN_RE.test(t);

/** What the public page and its image may show: the score and the counts, nothing else. */
export type ScoreSnapshot = {
  score: number;
  found: number;
  breaches: number;
  images: number;
  brokers: number;
  accounts: number;
  threads: number;
  /** people-search sites nothing was matched on: in the score (1 each), never "found" */
  directories: number;
};

const COLS = 'score, found, breaches, images, brokers, accounts, threads, directories';

/** The scan's share token, made on the first tap and reused after that. The snapshot is the one taken the first time. */
export async function shareTokenFor(scanId: string, score: number, t: Tally): Promise<string> {
  const had = await q1<{ token: string }>('select token from score_shares where scan_id = $1', [scanId]);
  if (had) return had.token;
  await q(
    `insert into score_shares (token, scan_id, ${COLS}) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict (scan_id) do nothing`,
    [id('', TOKEN_LEN), scanId, score, t.found, t.breaches, t.images, t.brokers, t.accounts, t.threads, t.directories],
  );
  // Two taps at once: whichever insert won is the token for both.
  const row = await q1<{ token: string }>('select token from score_shares where scan_id = $1', [scanId]);
  if (!row) throw new Error('score share not stored');
  return row.token;
}

export async function getScoreShare(token: string): Promise<ScoreSnapshot | null> {
  if (!isShareToken(token)) return null;
  const row = await q1<Omit<ScoreSnapshot, 'directories'> & { directories: number | null }>(`select ${COLS} from score_shares where token = $1`, [token]);
  return row && { ...row, directories: row.directories ?? directoriesOf(row) };
}

/**
 * A snapshot from before the directories were stored. With nothing found, all of its score is the directories (1 weight each,
 * lib/scoring.ts), so their number is read back from the score: 21 → 6. With something found it can't be told apart: 0.
 */
export function directoriesOf(c: Pick<ScoreSnapshot, 'score' | 'found'>): number {
  if (c.found > 0 || c.score <= 0 || c.score >= 96) return 0;
  return Math.max(0, Math.round(-24 * Math.log(1 - c.score / 96)));
}

export const SEVERITY_LABEL = { high: 'High exposure', medium: 'Medium exposure', low: 'Low exposure' } as const;

const s = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many);

/**
 * The counts as rows, in the words the results page uses (summary.ts → stats, hero). Kinds with nothing found are left out.
 * The people-search sites to check are what a score without any match is made of, so they get their own row ("6 broker sites
 * to check") and are never called found; with nothing found and nothing to check, the one row says so ("0 results found").
 */
export function shareRows(c: Omit<ScoreSnapshot, 'score' | 'directories'> & { directories?: number }): { n: number; label: string }[] {
  const dirs = c.directories ?? 0;
  const check = { n: dirs, label: s(dirs, 'broker site to check', 'broker sites to check') };
  if (!c.found) return dirs ? [check] : [{ n: 0, label: 'results found' }];
  const rows = [
    { n: c.found, label: s(c.found, 'result found', 'results found') },
    { n: c.breaches, label: s(c.breaches, 'data breach', 'data breaches') },
    { n: c.images, label: s(c.images, 'indexed photo') },
    { n: c.brokers, label: s(c.brokers, 'broker listing') },
    { n: c.accounts, label: s(c.accounts, 'account trace') },
    { n: c.threads, label: s(c.threads, 'thread or page', 'threads & pages') },
  ];
  return [...rows, check].filter((r, i) => i === 0 || r.n > 0);
}
