import { readLeakAlertUnsubscribe } from '@/lib/magic';
import { leakAlertConfirmPage, leakAlertUnsubscribedPage } from '@/lib/email';
import { unsubscribe } from '@/lib/leak-alerts';

// Leak-alert emails carry this link and a one-click List-Unsubscribe header (RFC 8058) that POSTs here. Separate from
// /api/unsubscribe (scan reminders): leaving one list never touches the other.
const html = (body: string, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });

/** Opening the link asks for one more tap: link scanners in mail filters open every link and must not unsubscribe anyone. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = url.searchParams.get('t') ?? '';
  if (!(await readLeakAlertUnsubscribe(token))) return html(leakAlertUnsubscribedPage(false), 400);
  return html(leakAlertConfirmPage(`${url.pathname}?t=${encodeURIComponent(token)}`));
}

/** The confirm button and the mail client's one-click unsubscribe. */
export async function POST(req: Request) {
  const optinId = await readLeakAlertUnsubscribe(new URL(req.url).searchParams.get('t') ?? '');
  if (!optinId) return html(leakAlertUnsubscribedPage(false), 400);
  await unsubscribe(optinId);
  return html(leakAlertUnsubscribedPage(true));
}
