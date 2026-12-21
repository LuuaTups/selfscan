import { redirect } from 'next/navigation';
import { loadScan } from '@/lib/scans';
import { TrackView } from '@/components/ui';
import { LiveScan } from './LiveScan';
import { focusOf } from '@/lib/intents';

export default async function ScanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { scan } = await loadScan(id);
  if (scan.status === 'done') redirect(`/s/${id}/results`);
  return (
    <div className="pb-10">
      {/* No JavaScript: reload until the scan is done, then this page redirects to the results. (Broken JavaScript: see app/layout.tsx.) */}
      {scan.status !== 'failed' && (
        <noscript>
          <meta httpEquiv="refresh" content="5" />
        </noscript>
      )}
      <TrackView screen="scan" scanId={id} />
      <LiveScan
        scanId={id}
        name={scan.name}
        email={scan.contact_email}
        focus={focusOf(scan.intent)}
      />
    </div>
  );
}
