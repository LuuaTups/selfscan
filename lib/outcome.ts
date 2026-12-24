import 'server-only';
import { autoChooseCandidate, getFindings, parseImages, type ScanRow } from './scans';
import { confirmed, isBreach, isCoverage, isPossible, matched } from './scoring';
import { directoryCoverage } from './search/signals';
import type { Finding } from './search/types';
import { matchType } from './view';

/**
 * What a finished scan came up with, counted in this one place. The end of the scanning screen (lib/scanlive.ts → status and
 * stream) and the results page both read it, so the two can't show different numbers.
 */
export function tally(found: Finding[], directories: Finding[], images: number) {
  const breaches = found.filter(isBreach);
  const pages = found.filter((f) => !isBreach(f));
  return {
    found: found.length,
    sure: confirmed(found).length,
    possible: found.filter(isPossible).length,
    directories: directories.length,
    /** real photos only: lib/photos.ts */
    images,
    breaches: breaches.length,
    passwords: breaches.filter((f) => f.signal === 'password_breach').length,
    /** public pages, without the breaches: nobody can "open" a breach */
    pages: pages.length,
    brokers: pages.filter((f) => f.category === 'broker').length,
    /** a profile, an old account, or a breached site they had an account on */
    accounts: found.filter((f) => f.category === 'social' || f.category === 'old_account').length,
    /** the same without the breaches: profiles and old accounts that are open pages, so it never overlaps `breaches` */
    openAccounts: pages.filter((f) => f.category === 'social' || f.category === 'old_account').length,
    threads: pages.filter((f) => f.category === 'mention' || matchType(f) === 'Forum thread' || matchType(f) === 'Archived page').length,
  };
}
export type Tally = ReturnType<typeof tally>;

/** A finished scan as the person gets to see it: only the profile that was chosen for them, matches apart from sites to rule out, real photos. */
export async function scanOutcome(row: ScanRow) {
  // Never a "which one is you?" step: a scan from before this was automatic gets its strongest profile here.
  const scan = await autoChooseCandidate(row);
  const stored = await getFindings(scan);
  const findings = matched(stored);
  // People-search sites no listing was matched on: to rule out, never counted as found. Scans from before they were stored get them here.
  const listed = stored.filter(isCoverage);
  const directories = listed.length ? listed : directoryCoverage(findings);
  const images = parseImages(scan.discovered_images);
  return { scan, findings, directories, images, counts: tally(findings, directories, images.length) };
}
