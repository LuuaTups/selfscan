import { redirect } from 'next/navigation';
import { getCandidates, loadScan } from '@/lib/scans';
import { TrackView } from '@/components/ui';
import { q } from '@/lib/db';
import { isEmail } from '@/lib/target';
import { Picker } from './Picker';

export default async function Pick({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { scan } = await loadScan(id);
  if (scan.status !== 'done') redirect(`/s/${id}/scan`);
  // The city they typed (optional) puts the likeliest person first.
  const city = scan.city?.split(',')[0].trim().toLowerCase();
  const near = (c: { location?: string }) => (city && c.location?.toLowerCase().includes(city) ? 0 : 1);
  const candidates = (await getCandidates(id)).sort((a, b) => near(a) - near(b));
  const countRows = await q<{ cid: string; n: string }>('select candidate_id as cid, count(*)::text as n from findings where scan_id = $1 group by candidate_id', [id]);
  const counts = Object.fromEntries(countRows.map((r) => [r.cid, Number(r.n)]));
  if (candidates.length <= 1) redirect(`/s/${id}/results`);
  return (
    <div className="mx-auto max-w-[860px] pb-10">
      <TrackView screen="pick" scanId={id} props={{ candidates: candidates.length }} />
      <h1 className="display mt-7 text-[42px] sm:text-[60px] md:mt-12">{isEmail(scan.name) ? 'Which one is you?' : `Which ${scan.name} are you?`}</h1>
      <p className="mt-3 text-[16px] leading-relaxed text-mute">{isEmail(scan.name) ? `Your email leads to ${candidates.length} possible people.` : `We found ${candidates.length} people with this name.`} Tap yours so your results only include you.</p>
      <Picker scanId={id} candidates={candidates} counts={counts} initial={scan.chosen_candidate_id} />
    </div>
  );
}
