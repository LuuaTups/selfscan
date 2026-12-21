import { q } from '@/lib/db';
import { readUnsubscribe } from '@/lib/magic';
import { unsubscribedPage } from '@/lib/email';

// Reminder emails carry this link (and a one-click List-Unsubscribe header that POSTs here).
async function unsubscribe(req: Request) {
  const token = new URL(req.url).searchParams.get('t') ?? '';
  const scanId = await readUnsubscribe(token);
  if (scanId) {
    await q('update scans set email_opt_in = false where id = $1', [scanId]);
    await q('delete from emails where scan_id = $1 and sent_at is null', [scanId]);
  }
  return scanId;
}

export async function GET(req: Request) {
  await unsubscribe(req);
  return new Response(unsubscribedPage(), { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

export async function POST(req: Request) {
  await unsubscribe(req);
  return new Response(null, { status: 200 });
}
