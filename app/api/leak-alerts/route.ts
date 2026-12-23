import { NextResponse, after } from 'next/server';
import { q1 } from '@/lib/db';
import { isEmail, normalizeEmail } from '@/lib/target';
import { HOUR, allowAll, clientIp } from '@/lib/ratelimit';
import { maskEmail, optIn, sendWelcome } from '@/lib/leak-alerts';

// Free leak-alert sign-up from the results page (app/s/[id]/results/LeakAlertsOptIn.tsx). Single opt-in: tapping the button
// next to the consent line is the consent. The answer is the same whether the address is new, already on the list, or the scan
// id is unknown, so the form can't be used to find out who signed up or which scans exist.
const OK = () => NextResponse.json({ ok: true });

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 400 });

  // Honeypot: a field people never see. Bots that fill it get the normal answer and nothing is stored or sent.
  if (typeof body.website === 'string' && body.website.trim()) return OK();

  const email = normalizeEmail(body.email);
  if (!isEmail(email)) return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
  const scanId = typeof body.scanId === 'string' ? body.scanId.slice(0, 64) : '';

  const ip = clientIp(req);
  if (!allowAll([[`leakalert:ip:${ip}`, 5, HOUR], [`leakalert:email:${email}`, 3, 24 * HOUR]])) {
    return NextResponse.json({ error: 'Too many tries. Please wait a while and try again.' }, { status: 429 });
  }

  try {
    if (!scanId || !(await q1('select 1 from scans where id = $1', [scanId]))) return OK();
    const r = await optIn({ email, scanId, ip, source: 'results' });
    // After the response: the SMTP queue is slow. Never sent twice to an address that is already on the list.
    if (r.welcome) after(() => sendWelcome(r.id, email).catch((e) => console.error('[leak-alerts] welcome', String(e).slice(0, 200))));
  } catch (e) {
    console.error(`[leak-alerts] opt-in failed for ${maskEmail(email)}`, String(e).slice(0, 200));
    return NextResponse.json({ error: 'Something went wrong and you were not signed up. Please try again.' }, { status: 500 });
  }
  return OK();
}
