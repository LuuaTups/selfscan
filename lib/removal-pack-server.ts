import 'server-only';
import { q } from './db';
import { getFindings, type ScanRow } from './scans';
import type { User } from './session';
import { isEmail } from './target';
import { buildRemovalPack, type RemovalPack } from './removal-pack';

/** Ticked checklist items for this scan and account. */
export async function packProgress(scanId: string, userId: string): Promise<Record<string, boolean>> {
  const rows = await q<{ item_key: string; done: boolean }>('select item_key, done from removal_pack_progress where scan_id = $1 and user_id = $2', [scanId, userId]);
  return Object.fromEntries(rows.map((r) => [r.item_key, !!r.done]));
}

/** The buyer's pack, built from the scan's current findings and their saved ticks. */
export async function loadRemovalPack(scan: ScanRow, user: User): Promise<RemovalPack> {
  const [findings, progress] = await Promise.all([getFindings(scan), packProgress(scan.id, user.id)]);
  return buildRemovalPack({
    scanId: scan.id,
    target: scan.name,
    // Only a name we really have: the account's, or the one that was searched. Never guessed from an email address.
    name: user.name ?? (isEmail(scan.name) ? null : scan.name),
    email: user.email ?? scan.contact_email ?? (isEmail(scan.name) ? scan.name : null),
    scanDate: scan.created_at,
    findings,
    images: scan.discovered_images ?? [],
    progress,
  });
}
