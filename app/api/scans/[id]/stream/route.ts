import { loadScanApi } from '@/lib/scans';
import { isRunning, startScan } from '@/lib/scanjob';
import { scanSnapshot } from '@/lib/scanlive';

export const dynamic = 'force-dynamic';

// Server-Sent Events: tails the scan's rows in the DB and streams every real change.
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const found = await loadScanApi(id);
  if (!found) return new Response('Not found', { status: 404 });

  const { scan } = found;
  if (scan.status === 'created' || (scan.status === 'scanning' && !isRunning(id)) || (scan.status === 'failed' && scan.fail_reason !== 'busy')) {
    startScan(scan);
  }

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {}
      };
      // 2 KB comment first: some proxies hold back small responses until a buffer fills.
      try {
        controller.enqueue(enc.encode(`:${' '.repeat(2048)}\n\n`));
      } catch {}
      const sentSrc = new Map<string, string>();
      const sentFindings = new Set<string>();
      const sentPeople = new Map<string, number>();
      let lastProgress = -1;
      let lastPhotos = 0;
      const deadline = Date.now() + 5 * 60_000;
      let lastPing = Date.now();

      while (!req.signal.aborted && Date.now() < deadline) {
        const snap = await scanSnapshot(id);
        if (!snap) break;
        for (const src of snap.sources) {
          const key = `${src.status}:${src.hits}`;
          if (sentSrc.get(src.id) !== key) {
            sentSrc.set(src.id, key);
            send('source', src);
          }
        }
        for (const f of snap.hits) {
          if (sentFindings.has(f.id)) continue;
          sentFindings.add(f.id);
          send('hit', f);
        }
        for (const p of snap.people) {
          if (sentPeople.get(p.id) !== p.hits) {
            sentPeople.set(p.id, p.hits);
            send('person', p);
          }
        }
        if (snap.progress.done !== lastProgress) {
          lastProgress = snap.progress.done;
          send('progress', snap.progress);
        }
        if (snap.photos !== lastPhotos) {
          lastPhotos = snap.photos;
          send('photos', lastPhotos);
        }
        if (snap.status === 'done') {
          send('done', { next: snap.next, summary: snap.summary });
          break;
        }
        if (snap.status === 'failed') {
          send('failed', { reason: snap.reason });
          break;
        }
        // Keep-alive comment so proxies don't cut a quiet stream.
        if (Date.now() - lastPing > 15_000) {
          lastPing = Date.now();
          try {
            controller.enqueue(enc.encode(': ping\n\n'));
          } catch {}
        }
        await new Promise((r) => setTimeout(r, 350));
      }
      try {
        controller.close();
      } catch {}
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
