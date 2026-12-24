// Free leak alerts: opt-in (POST /api/leak-alerts), the weekly check (lib/leak-alerts.ts → runLeakAlerts), and the two
// unsubscribe endpoints (/api/leak-alerts/unsubscribe for alerts, /api/unsubscribe for scan reminders).
import { afterEach, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { POST as optInRoute } from '@/app/api/leak-alerts/route';
import { GET as laUnsubGet, POST as laUnsubPost } from '@/app/api/leak-alerts/unsubscribe/route';
import { GET as remUnsubGet, POST as remUnsubPost } from '@/app/api/unsubscribe/route';
import { GET as cronRoute } from '@/app/api/cron/leak-alerts/route';
import { MAX_CHECKS_PER_RUN, isReservedEmail, maskEmail, optIn, runLeakAlerts, unsubscribe } from '@/lib/leak-alerts';
import { leakAlertUnsubscribeLink, magicLink, unsubscribeLink } from '@/lib/magic';
import { captureEmails, flushAfter, insertScan, jsonRequest, q, q1, type SentEmail } from '../helpers';

let sent: SentEmail[] = [];
/** XposedOrNot answers by address; the catalog names the breaches. */
let breachesOf: Record<string, string[] | 'error'> = {};
const CATALOG = [
  { breachID: 'Adobe', domain: 'adobe.com', breachedDate: '2013-10-04', exposedData: ['Email addresses', 'Passwords'] },
  { breachID: 'Canva', domain: 'canva.com', breachedDate: '2019-05-24', exposedData: ['Names', 'Email addresses'] },
  { breachID: 'SecretClinic', domain: 'clinic.example', breachedDate: '2020-01-01', exposedData: ['Health'], sensitive: true },
];
beforeEach(async () => {
  await flushAfter();
  sent = captureEmails();
  breachesOf = {};
  const resend = (globalThis as any).__fetchHandler;
  (globalThis as any).__fetchHandler = async (url: string, init?: RequestInit) => {
    if (url === 'https://api.xposedornot.com/v1/breaches') return Response.json({ exposedBreaches: CATALOG });
    const m = /check-email\/(.+)$/.exec(url);
    if (m) {
      const b = breachesOf[decodeURIComponent(m[1])];
      if (b === 'error') return new Response('quota', { status: 429 });
      return b ? Response.json({ breaches: [b] }) : Response.json({ Error: 'Not found' }, { status: 404 });
    }
    return resend(url, init);
  };
  delete process.env.BREACH_CHECK; // on, against the fake XposedOrNot above
});
afterEach(() => {
  process.env.BREACH_CHECK = 'off';
});

const signUp = (body: Record<string, unknown>, ip?: string) => optInRoute(jsonRequest('http://test.local/api/leak-alerts', body, { ip }));
const optinFor = (email: string) => q1('select * from leak_alert_optins where lower(email) = $1', [email]);
let n = 0;
const realAddress = () => `qa-leak${process.pid}-${++n}@qa-mail.ee`; // not a reserved domain, so it is checked (the network is fake)

describe('POST /api/leak-alerts (opt-in)', () => {
  test('stores the consent and sends one welcome email with a one-click unsubscribe', async () => {
    const scan = await insertScan();
    const email = realAddress();
    const res = await signUp({ email: email.toUpperCase(), scanId: scan.id }, '10.5.5.5');
    assert.deepEqual(await res.json(), { ok: true });
    const row = (await optinFor(email))!;
    assert.equal(row.email, email);
    assert.equal(row.scan_id, scan.id);
    assert.equal(row.ip, '10.5.5.5');
    assert.equal(row.source, 'results');
    assert.ok(row.consent_at);
    assert.equal(row.is_test, false);
    assert.equal(row.known_breaches, null);

    await flushAfter();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, email);
    assert.match(sent[0].subject, /leak alerts/);
    const unsub = sent[0].headers['List-Unsubscribe'];
    assert.match(unsub, /^<http:\/\/test\.local\/api\/leak-alerts\/unsubscribe\?t=.+>$/);
    assert.equal(sent[0].headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  });

  test('signing up twice sends no second welcome; same answer', async () => {
    const scan = await insertScan();
    const email = realAddress();
    await signUp({ email, scanId: scan.id });
    await signUp({ email, scanId: scan.id });
    await flushAfter();
    assert.equal(sent.length, 1);
    assert.equal((await q('select 1 from leak_alert_optins where lower(email) = $1', [email])).length, 1);
  });

  test('an unknown scan id gets the same ok answer and nothing is stored', async () => {
    const email = realAddress();
    assert.deepEqual(await (await signUp({ email, scanId: 's_does_not_exist' })).json(), { ok: true });
    assert.deepEqual(await (await signUp({ email })).json(), { ok: true });
    assert.equal(await optinFor(email), null);
  });

  test('honeypot, bad email, bad body', async () => {
    const scan = await insertScan();
    const email = realAddress();
    assert.deepEqual(await (await signUp({ email, scanId: scan.id, website: 'x' })).json(), { ok: true });
    assert.equal(await optinFor(email), null);
    assert.equal((await signUp({ email: 'nope', scanId: scan.id })).status, 400);
    assert.equal((await optInRoute(new Request('http://test.local/x', { method: 'POST', body: '{' }))).status, 400);
  });

  test('rate limited per IP', async () => {
    const scan = await insertScan();
    for (let i = 0; i < 5; i++) assert.equal((await signUp({ email: realAddress(), scanId: scan.id }, '10.66.0.1')).status, 200);
    assert.equal((await signUp({ email: realAddress(), scanId: scan.id }, '10.66.0.1')).status, 429);
  });

  test('a reserved test address is stored as a test row and never mailed', async () => {
    const scan = await insertScan();
    await signUp({ email: 'qa-smoke-1@example.com', scanId: scan.id });
    await flushAfter();
    assert.equal((await optinFor('qa-smoke-1@example.com'))!.is_test, true);
    assert.equal(sent.length, 0);
  });

  test('coming back after an unsubscribe is a fresh consent: welcome again, baseline restarts', async () => {
    const scan = await insertScan();
    const email = realAddress();
    const first = await optIn({ email, scanId: scan.id, ip: null, source: 'results' });
    await q(`update leak_alert_optins set known_breaches = '["adobe"]'::jsonb, last_checked_at = now() where id = $1`, [first.id]);
    await unsubscribe(first.id);
    const again = await optIn({ email, scanId: scan.id, ip: '1.2.3.4', source: 'results' });
    assert.deepEqual(again, { id: first.id, welcome: true });
    const row = (await optinFor(email))!;
    assert.equal(row.unsubscribed_at, null);
    assert.equal(row.known_breaches, null);
    assert.equal(row.last_checked_at, null);
  });
});

describe('unsubscribe', () => {
  async function optedIn() {
    const scan = await insertScan();
    const email = realAddress();
    const r = await optIn({ email, scanId: scan.id, ip: null, source: 'results' });
    const link = await leakAlertUnsubscribeLink(r.id);
    return { id: r.id, email, link };
  }

  test('GET only asks for confirmation (mail scanners open links); POST unsubscribes', async () => {
    const { id, email, link } = await optedIn();
    const get = await laUnsubGet(new Request(link));
    assert.equal(get.status, 200);
    assert.match(await get.text(), /<form method="post"/);
    assert.equal((await optinFor(email))!.unsubscribed_at, null, 'opening the link changes nothing');

    const post = await laUnsubPost(new Request(link, { method: 'POST' }));
    assert.equal(post.status, 200);
    assert.match(await post.text(), /unsubscribed/);
    const at = (await optinFor(email))!.unsubscribed_at;
    assert.ok(at);
    await laUnsubPost(new Request(link, { method: 'POST' }));
    assert.equal(String((await optinFor(email))!.unsubscribed_at), String(at), 'a second click keeps the first date');
    assert.equal(id.startsWith('la_'), true);
  });

  test('a bad or foreign token is refused with 400 and unsubscribes nobody', async () => {
    const { email } = await optedIn();
    const scan = await insertScan();
    for (const t of ['', 'garbage', new URL(await unsubscribeLink(scan.id)).searchParams.get('t')!, (await magicLink(scan.id)).split('/r/')[1]]) {
      const url = `http://test.local/api/leak-alerts/unsubscribe?t=${encodeURIComponent(t)}`;
      assert.equal((await laUnsubPost(new Request(url, { method: 'POST' }))).status, 400);
      assert.equal((await laUnsubGet(new Request(url))).status, 400);
    }
    assert.equal((await optinFor(email))!.unsubscribed_at, null);
  });

  test('the reminder unsubscribe turns off reminders for that scan only, and never touches leak alerts', async () => {
    const { email } = await optedIn();
    const scan = await insertScan({ email_opt_in: true });
    const other = await insertScan({ email_opt_in: true });
    await q(`insert into emails (id, scan_id, kind, send_after) values ($1,$2,'reminder',now()), ($3,$2,'sent_one',now())`, [`em_${scan.id}`, scan.id, `em2_${scan.id}`]);
    await q(`update emails set sent_at = now() where id = $1`, [`em2_${scan.id}`]);
    const link = await unsubscribeLink(scan.id);
    const res = await remUnsubPost(new Request(link, { method: 'POST' }));
    assert.equal(res.status, 200);
    assert.equal((await q1('select email_opt_in from scans where id = $1', [scan.id]))!.email_opt_in, false);
    assert.equal((await q1('select email_opt_in from scans where id = $1', [other.id]))!.email_opt_in, true);
    assert.deepEqual((await q('select id from emails where scan_id = $1', [scan.id])).map((r) => r.id), [`em2_${scan.id}`], 'unsent ones dropped, sent history kept');
    assert.equal((await optinFor(email))!.unsubscribed_at, null);
    // A leak-alert token is not a reminder token.
    const la = new URL(await leakAlertUnsubscribeLink('la_x')).searchParams.get('t')!;
    const page = await remUnsubGet(new Request(`http://test.local/api/unsubscribe?t=${la}`));
    assert.equal(page.status, 200);
    assert.equal((await q1('select email_opt_in from scans where id = $1', [other.id]))!.email_opt_in, true);
  });
});

describe('runLeakAlerts (weekly check)', () => {
  async function due(email: string, known: string[] | null, over: Record<string, unknown> = {}) {
    const scan = await insertScan();
    const r = await optIn({ email, scanId: scan.id, ip: null, source: 'results' });
    await q(`update leak_alert_optins set known_breaches = $2::jsonb, last_checked_at = $3 where id = $1`, [r.id, known ? JSON.stringify(known) : null, known ? new Date(Date.now() - 8 * 86400_000).toISOString() : null]);
    for (const [k, v] of Object.entries(over)) await q(`update leak_alert_optins set ${k} = $2 where id = $1`, [r.id, v]);
    return r.id;
  }
  const clearQueue = () => q(`update leak_alert_optins set last_checked_at = now(), known_breaches = coalesce(known_breaches, '[]'::jsonb)`);

  test('the first check stores a baseline and sends nothing', async () => {
    await clearQueue();
    const email = realAddress();
    breachesOf[email] = ['Adobe'];
    const id = await due(email, null);
    const r = await runLeakAlerts();
    assert.deepEqual(r, { checked: 1, baselines: 1, alerts: 0, stopped: false });
    const row = (await q1('select * from leak_alert_optins where id = $1', [id]))!;
    assert.deepEqual(row.known_breaches, ['adobe']);
    assert.ok(row.last_checked_at);
    assert.equal(sent.length, 0);
  });

  test('a new breach since the baseline: one email, sensitive breaches only counted, never named', async () => {
    await clearQueue();
    const email = realAddress();
    breachesOf[email] = ['Adobe', 'Canva', 'SecretClinic'];
    const id = await due(email, ['adobe']);
    const r = await runLeakAlerts();
    assert.deepEqual(r, { checked: 1, baselines: 0, alerts: 1, stopped: false });
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, email);
    assert.match(sent[0].subject, /^2 data breaches newly listed/);
    assert.match(sent[0].html, /Canva/);
    assert.ok(!sent[0].html.includes('Adobe'), 'the already known breach is not news');
    assert.ok(!sent[0].html.includes('SecretClinic'), 'a sensitive breach is never named');
    assert.match(sent[0].html, /1 more we don't name/);
    assert.ok(sent[0].headers['List-Unsubscribe']);
    const row = (await q1('select * from leak_alert_optins where id = $1', [id]))!;
    assert.deepEqual([...row.known_breaches].sort(), ['adobe', 'canva', 'secretclinic']);
    assert.equal(row.alerts_sent, 1);
    assert.ok(row.last_alert_at);
  });

  test('nothing new: no email; a breach that drops out of the answer stays known', async () => {
    await clearQueue();
    const email = realAddress();
    breachesOf[email] = ['Canva'];
    const id = await due(email, ['adobe', 'canva']);
    assert.equal((await runLeakAlerts()).alerts, 0);
    assert.equal(sent.length, 0);
    assert.deepEqual([...(await q1('select known_breaches from leak_alert_optins where id = $1', [id]))!.known_breaches].sort(), ['adobe', 'canva']);
  });

  test('unsubscribed, test and recently checked rows are skipped', async () => {
    await clearQueue();
    const a = realAddress();
    breachesOf[a] = ['Adobe'];
    const id = await due(a, []);
    await unsubscribe(id);
    await due('qa-smoke-2@example.com', []);
    const r = await runLeakAlerts();
    assert.equal(r.checked, 0);
    assert.equal(sent.length, 0);
  });

  test('a failed check stops the run and keeps the address first in the queue', async () => {
    await clearQueue();
    const a = realAddress();
    const b = realAddress();
    breachesOf[a] = 'error';
    breachesOf[b] = ['Adobe'];
    const idA = await due(a, null);
    await due(b, null);
    const r = await runLeakAlerts();
    assert.deepEqual(r, { checked: 0, baselines: 0, alerts: 0, stopped: true });
    assert.equal((await q1('select last_checked_at from leak_alert_optins where id = $1', [idA]))!.last_checked_at, null);
  });

  test('BREACH_CHECK=off: nothing is checked', async () => {
    await clearQueue();
    process.env.BREACH_CHECK = 'off';
    await due(realAddress(), null);
    assert.equal((await runLeakAlerts()).stopped, true);
  });

  test(`at most ${MAX_CHECKS_PER_RUN} checks a run`, async () => {
    await clearQueue();
    for (let i = 0; i < MAX_CHECKS_PER_RUN + 3; i++) {
      const e = realAddress();
      breachesOf[e] = [];
      await due(e, null);
    }
    assert.equal((await runLeakAlerts()).checked, MAX_CHECKS_PER_RUN);
  });

  test('a send that fails keeps the baseline, so the same breach is tried again next time', async () => {
    await clearQueue();
    const email = realAddress();
    breachesOf[email] = ['Adobe', 'Canva'];
    const id = await due(email, ['adobe']);
    const prev = (globalThis as any).__fetchHandler;
    (globalThis as any).__fetchHandler = async (url: string, init?: RequestInit) => (url.includes('resend') ? new Response('no', { status: 500 }) : prev(url, init));
    const r = await runLeakAlerts();
    assert.equal(r.alerts, 0);
    const row = (await q1('select * from leak_alert_optins where id = $1', [id]))!;
    assert.deepEqual(row.known_breaches, ['adobe']);
    assert.equal(row.alerts_sent, 0);
  });

  test('the cron endpoint needs the secret when one is set', async () => {
    process.env.CRON_SECRET = 'cron_unit';
    try {
      assert.equal((await cronRoute(new Request('http://test.local/api/cron/leak-alerts'))).status, 401);
      process.env.BREACH_CHECK = 'off';
      const ok = await cronRoute(new Request('http://test.local/api/cron/leak-alerts', { headers: { authorization: 'Bearer cron_unit' } }));
      assert.equal(ok.status, 200);
      assert.ok('checked' in (await ok.json()));
    } finally {
      delete process.env.CRON_SECRET;
    }
  });
});

describe('helpers', () => {
  test('isReservedEmail', () => {
    for (const e of ['a@example.com', 'a@EXAMPLE.org', 'a@example.net', 'a@localhost', 'a@x.test', 'a@foo.invalid', 'a@b.example']) assert.equal(isReservedEmail(e), true, e);
    for (const e of ['a@gmail.com', 'a@example.co', 'a@myexample.com', 'a@testing.com']) assert.equal(isReservedEmail(e), false, e);
  });
  test('maskEmail never shows the full address', () => {
    assert.equal(maskEmail('jane.doe@gmail.com'), 'j***@gmail.com');
    assert.equal(maskEmail('nope'), '***');
  });
});
