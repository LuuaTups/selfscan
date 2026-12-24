import 'server-only';
import { q, q1 } from './db';
import { scanOutcome, type Tally } from './outcome';
import { parseImages, type ScanRow } from './scans';
import { isBreach } from './scoring';
import type { Finding, Signal } from './search/types';

// One snapshot of a running scan — used by the SSE stream and by the polling fallback
// (some proxies buffer event streams, so the client switches to polling when nothing arrives).

export type LiveSource = { id: string; name: string; domain: string; status: string; hits: number };
/** One stored match, without its title, snippet or link: those stay sealed until the results page decides what to show. */
export type LiveHit = { id: string; category: string; sourceName: string; sourceDomain: string; breach: boolean; possible: boolean; candidateId: string | null };
export type LivePerson = { id: string; location: string | null; headline: string | null; hits: number };
export type LiveSnapshot = {
  status: 'created' | 'scanning' | 'done' | 'failed';
  progress: { done: number; total: number };
  sources: LiveSource[];
  hits: LiveHit[];
  people: LivePerson[];
  /** Real photos the search has returned so far. */
  photos: number;
  /** Once the scan is done: the exact counts the results page shows. Until then the hits above are raw. */
  summary: LiveSummary | null;
  next: 'results' | null;
  reason: string | null;
};

/** `directories`: people-search sites to check, never part of `found` (the results page shows them apart, and so does the share card). */
export type LiveSummary = Pick<Tally, 'found' | 'images' | 'breaches' | 'brokers' | 'directories'>;

/** Per source, how many of the final results came from it. Pages on ordinary sites belong to the open-web rows, breaches to the index. */
function finalSources(sources: LiveSource[], findings: Finding[]): LiveSource[] {
  const rows = new Set(sources.map((s) => s.domain));
  const count = (domain: string) => findings.filter((f) => !isBreach(f) && f.sourceDomain === domain).length;
  let open = findings.filter((f) => !isBreach(f) && !rows.has(f.sourceDomain)).length;
  return sources.map((s) => {
    if (s.id === 'xposedornot') return { ...s, hits: findings.filter(isBreach).length };
    if (s.id !== 'web' && s.id !== 'news') return { ...s, hits: count(s.domain) };
    const hits = Math.min(open, s.hits);
    open -= hits;
    return { ...s, hits: hits + count(s.domain) };
  });
}

export async function scanSnapshot(id: string): Promise<LiveSnapshot | null> {
  const [s, sources, findings, people] = await Promise.all([
    q1<{ status: LiveSnapshot['status']; progress_done: number; progress_total: number; photos: unknown; fail_reason: string | null }>(
      `select status, progress_done, progress_total, discovered_images as photos, fail_reason from scans where id = $1`,
      [id],
    ),
    q<{ source_id: string; name: string; domain: string; status: string; hits: number }>(
      'select source_id, name, domain, status, hits from scan_sources where scan_id = $1 order by seq',
      [id],
    ),
    q<{ id: string; category: string; source_name: string; source_domain: string; signal: Signal | null; confidence: string | null; candidate_id: string | null }>(
      // Directories nothing was matched on are not hits
      `select id, category, source_name, source_domain, signal, confidence, candidate_id from findings where scan_id = $1 and signal is distinct from 'coverage' order by created_at, id`,
      [id],
    ),
    q<{ id: string; location: string | null; headline: string | null }>('select id, location, headline from candidates where scan_id = $1 order by id', [id]),
  ]);
  if (!s) return null;
  const live = sources.map((r) => ({ id: r.source_id, name: r.name, domain: r.domain, status: r.status, hits: Number(r.hits) }));
  // Read after the scan was seen as done, so nothing is missing from it.
  const row = s.status === 'done' ? await q1<ScanRow>('select * from scans where id = $1', [id]) : null;
  const outcome = row && (await scanOutcome(row));
  return {
    status: s.status,
    progress: { done: s.progress_done, total: s.progress_total },
    sources: outcome ? finalSources(live, outcome.findings) : live,
    // Only metadata while scanning — the content is revealed (or blurred) on the results screen.
    hits: findings.map((f) => ({ id: f.id, category: f.category, sourceName: f.source_name, sourceDomain: f.source_domain, breach: isBreach({ signal: f.signal ?? undefined }), possible: f.confidence === 'possible', candidateId: f.candidate_id })),
    people: people.map((p) => ({ ...p, hits: findings.filter((f) => f.candidate_id === p.id).length })),
    photos: parseImages(s.photos).length,
    summary: outcome && { found: outcome.counts.found, images: outcome.counts.images, breaches: outcome.counts.breaches, brokers: outcome.counts.brokers, directories: outcome.counts.directories },
    next: s.status === 'done' ? 'results' : null,
    reason: s.fail_reason,
  };
}
