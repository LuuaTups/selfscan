// Shared test helpers: database fixtures, the Stripe stub's call log, captured emails, cookies and after() callbacks.
// Runs under tests/setup/register.mjs (see there for the environment every test file gets).
import { q, q1 } from '@/lib/db';

const g = globalThis as any;

// ---- Stripe stub (tests/stubs/stripe.mjs) ----------------------------------------------------------------------------
export type StripeCall = { name: string; args: any[] };
export function resetStripe(handlers: Record<string, (...args: any[]) => any> = {}) {
  g.__stripe ??= { calls: [], handlers: {}, constructed: 0 };
  g.__stripe.calls.length = 0;
  g.__stripe.handlers = { ...handlers };
  process.env.STRIPE_SECRET_KEY = 'sk_test_unit';
}
export const onStripe = (name: string, fn: (...args: any[]) => any) => {
  g.__stripe.handlers[name] = fn;
};
export const stripeCalls = (): StripeCall[] => [...(g.__stripe?.calls ?? [])];
/** Every call that could end, refund, pause or change a subscription or payment. */
export const MUTATING = /^(subscriptions\.(cancel|del|update|resume)|refunds\.create|subscriptionSchedules\.|paymentIntents\.cancel|invoices\.(voidInvoice|markUncollectible))/;
export const mutatingCalls = () => stripeCalls().filter((c) => MUTATING.test(c.name));

/** A Stripe subscription object as the API returns it, active by default. */
export function stripeSub(id: string, over: Record<string, any> = {}) {
  const end = Math.floor(Date.now() / 1000) + 365 * 86400;
  return {
    id,
    object: 'subscription',
    status: 'active',
    cancel_at_period_end: false,
    cancel_at: null,
    customer: 'cus_test',
    items: { data: [{ current_period_end: end, price: { id: 'price_1', lookup_key: 'selfscan_basic_year_099_usd_v3' } }] },
    ...over,
  };
}

// ---- emails ---------------------------------------------------------------------------------------------------------
export type SentEmail = { to: string; subject: string; html: string; headers: Record<string, string> };
/** Routes lib/email.ts through a fake Resend endpoint and returns the list every sent email is appended to. */
export function captureEmails(): SentEmail[] {
  const sent: SentEmail[] = [];
  process.env.RESEND_API_KEY = 're_unit_test';
  g.__fetchHandler = async (url: string, init?: RequestInit) => {
    if (url === 'https://api.resend.com/emails') {
      const b = JSON.parse(String(init?.body));
      sent.push({ to: b.to, subject: b.subject, html: b.html, headers: b.headers ?? {} });
      return new Response(JSON.stringify({ id: `em_${sent.length}` }), { status: 200 });
    }
    return undefined;
  };
  return sent;
}

// ---- next/headers + after() (tests/stubs) -----------------------------------------------------------------------------
export function setCookies(c: Record<string, string>) {
  g.__cookieJar ??= new Map();
  g.__cookieJar.clear();
  for (const [k, v] of Object.entries(c)) g.__cookieJar.set(k, v);
}
export const cookieValue = (name: string): string | undefined => g.__cookieJar?.get(name);
export async function flushAfter() {
  const queue: (() => unknown)[] = g.__afterQueue ?? [];
  while (queue.length) await queue.shift()!();
}

// ---- requests -------------------------------------------------------------------------------------------------------
let ipSeq = 0;
/** A distinct client IP per call unless one is given, so rate limits only bite where a test means them to. */
export function jsonRequest(url: string, body: unknown, opts: { ip?: string; method?: string; headers?: Record<string, string> } = {}) {
  return new Request(url, {
    method: opts.method ?? 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': opts.ip ?? `10.0.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`, ...(opts.headers ?? {}) },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

// ---- database fixtures ----------------------------------------------------------------------------------------------
let seq = 0;
const uniq = (p: string) => `${p}_${process.pid}_${++seq}`;

export async function insertScan(over: Record<string, unknown> = {}) {
  const row = { id: uniq('s'), visitor_id: 'vis_test', name: 'qa-person@example.com', status: 'done', ...over };
  const cols = Object.keys(row);
  await q(`insert into scans (${cols.join(',')}) values (${cols.map((_, i) => `$${i + 1}`).join(',')})`, Object.values(row));
  return (await q1('select * from scans where id = $1', [row.id]))!;
}

export async function insertUser(over: Record<string, unknown> = {}) {
  const id = (over.id as string) ?? uniq('u');
  const row = { id, provider: 'checkout', provider_sub: `sub:${id}`, ...over };
  const cols = Object.keys(row);
  await q(`insert into users (${cols.join(',')}) values (${cols.map((_, i) => `$${i + 1}`).join(',')})`, Object.values(row));
  return (await q1('select * from users where id = $1', [id]))!;
}

export async function insertSubscription(over: Record<string, unknown> & { user_id: string }) {
  const row = { stripe_subscription_id: uniq('sub'), sku: 'basic_year', status: 'active', ...over };
  const cols = Object.keys(row);
  await q(`insert into subscriptions (${cols.join(',')}) values (${cols.map((_, i) => `$${i + 1}`).join(',')})`, Object.values(row));
  return (await q1('select * from subscriptions where stripe_subscription_id = $1', [row.stripe_subscription_id]))!;
}

export async function insertPurchase(over: Record<string, unknown> & { user_id: string }) {
  const row = { id: uniq('pur'), items: JSON.stringify(['basic_year']), amount: 99, currency: 'usd', status: 'paid', kind: 'checkout', ...over };
  const cols = Object.keys(row);
  await q(`insert into purchases (${cols.join(',')}) values (${cols.map((_, i) => `$${i + 1}`).join(',')})`, Object.values(row));
  return (await q1('select * from purchases where id = $1', [row.id]))!;
}

export async function insertFinding(scanId: string, over: Record<string, unknown> = {}) {
  const row = { id: uniq('f'), scan_id: scanId, category: 'social', source_name: 'Src', source_domain: 'src.example', title: 'A page', surprise: 0.5, ...over };
  const cols = Object.keys(row);
  await q(`insert into findings (${cols.join(',')}) values (${cols.map((_, i) => `$${i + 1}`).join(',')})`, Object.values(row));
  return row;
}

export { q, q1 };
