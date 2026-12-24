// ref / intent tracking: what a scan remembers about how someone arrived (lib/createscan.ts via POST /api/scans), the intent
// table (lib/intents.ts), server events (lib/track.ts, POST /api/track) and the referral reward (lib/referral.ts).
import { afterEach, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { POST as scansRoute } from '@/app/api/scans/route';
import { POST as trackRoute } from '@/app/api/track/route';
import { createScan } from '@/lib/createscan';
import { FOCUS, INTENTS, focusOf, intentToConcern, resolveIntentParam } from '@/lib/intents';
import { track } from '@/lib/track';
import { getFlags } from '@/lib/flags';
import { referrerFor, rewardOnFirstRenewal } from '@/lib/referral';
import { mockProvider } from '@/lib/search/mock';
import { insertPurchase, insertScan, insertSubscription, insertUser, jsonRequest, mutatingCalls, onStripe, q, q1, resetStripe, setCookies, stripeCalls, stripeSub } from '../helpers';

const original = mockProvider.searchPerson;
beforeEach(() => {
  mockProvider.searchPerson = async function* () {
    yield { type: 'done' } as const;
  };
});
afterEach(() => {
  mockProvider.searchPerson = original;
});
let vis = 0;
const newVisitor = () => {
  const v = `vis_track_${process.pid}_${++vis}`;
  setCookies({ vid: v });
  return v;
};
const scanRow = (id: string) => q1('select * from scans where id = $1', [id]);

describe('createScan: ref and intent are stored with the scan', () => {
  test('ref is upper-cased and capped at 16; intent param, concern and click ids are kept', async () => {
    const v = newVisitor();
    const r = await createScan({ email: 'QA-Ref@Example.com', ref: 'abc123def456ghi789', intent: 'before_date', intentParam: 'date', // as app/page.tsx sends them
      fbclid: 'fb.1', ttclid: 't'.repeat(900) }, '10.1.1.1');
    assert.ok('id' in r);
    const s = (await scanRow(r.id))!;
    assert.equal(s.ref, 'ABC123DEF456GHI7');
    assert.equal(s.intent, 'date');
    assert.equal(s.concern, 'dating');
    assert.equal(s.name, 'qa-ref@example.com');
    assert.equal(s.contact_email, 'qa-ref@example.com');
    assert.equal(s.click_fb, 'fb.1');
    assert.equal(s.click_tt.length, 500);
    assert.equal(s.visitor_id, v);
    assert.equal(s.ip, '10.1.1.1');
    assert.ok(s.expires_at);
    const ev = (await q1(`select * from events where scan_id = $1 and name = 'scan_start'`, [r.id]))!;
    assert.equal(ev.visitor_id, v);
    assert.deepEqual(ev.props, { hook: null, ref: 'ABC123DEF456GHI7', by: 'email' });
    assert.deepEqual(ev.flags, getFlags(v));
  });

  test('intent ids work as params, unknown ones are dropped, and a hook decides the concern first', async () => {
    newVisitor();
    const a = (await createScan({ email: 'qa-i1@example.com', intent: 'recruiter_check' }, '10.1.1.2')) as { id: string };
    assert.deepEqual([(await scanRow(a.id))!.intent, (await scanRow(a.id))!.concern], ['recruiter', 'job']);
    const b = (await createScan({ email: 'qa-i2@example.com', intentParam: 'bogus', intent: 'bogus' }, '10.1.1.3')) as { id: string };
    assert.deepEqual([(await scanRow(b.id))!.intent, (await scanRow(b.id))!.concern], [null, null]);
    const c = (await createScan({ email: 'qa-i3@example.com', hook: 'dates', intentParam: 'scam' }, '10.1.1.4')) as { id: string };
    const sc = (await scanRow(c.id))!;
    assert.deepEqual([sc.hook, sc.concern, sc.intent], ['dates', 'dating', 'scam']);
    const d = (await createScan({ email: 'qa-i4@example.com', hook: 'not-a-hook', ref: '' }, '10.1.1.5')) as { id: string };
    assert.deepEqual([(await scanRow(d.id))!.hook, (await scanRow(d.id))!.ref], [null, null]);
  });

  test('"beat my score" vs: 0..100 integers only', async () => {
    newVisitor();
    const cases: [unknown, number | null][] = [['0', 0], [55, 55], ['100', 100], ['101', null], ['-1', null], ['4.5', null], ['', null], [null, null], ['abc', null]];
    for (const [i, [vs, want]] of cases.entries()) {
      newVisitor();
      const r = (await createScan({ email: `qa-vs${i}@example.com`, vs }, `10.2.0.${i}`)) as { id: string };
      assert.equal((await scanRow(r.id))!.vs, want, `vs=${String(vs)}`);
    }
  });

  test('bad input and the per-visitor limit', async () => {
    newVisitor();
    assert.deepEqual(await createScan({ email: 'nope' }, '10.3.0.1'), { error: 'Check your email address.', status: 400 });
    assert.deepEqual(await createScan({}, '10.3.0.1'), { error: 'Enter your email address.', status: 400 });
    for (let i = 0; i < 5; i++) assert.ok('id' in (await createScan({ email: `qa-lim${i}@example.com` }, '10.3.0.2')));
    assert.equal(((await createScan({ email: 'qa-lim9@example.com' }, '10.3.0.2')) as any).status, 429);
  });

  test('a native form submit within two minutes reuses the running scan', async () => {
    newVisitor();
    const a = (await createScan({ email: 'qa-native@example.com' }, '10.4.0.1', true)) as { id: string };
    const b = (await createScan({ email: 'qa-native@example.com' }, '10.4.0.1', true)) as { id: string };
    assert.equal(a.id, b.id);
  });

  test('POST /api/scans (no-JS form) keeps ref and intent on the way back after an error, never a valid email', async () => {
    newVisitor();
    const form = new URLSearchParams({ email: 'bad', ref: 'FRIEND1', intentParam: 'leaks', hook: 'dates' });
    const res = await scansRoute(new Request('http://test.local/api/scans', { method: 'POST', body: form, headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-forwarded-for': '10.4.1.1' } }));
    assert.equal(res.status, 303);
    const loc = new URLSearchParams(res.headers.get('location')!.slice(2));
    assert.equal(loc.get('scan_error'), 'email');
    assert.equal(loc.get('ref'), 'FRIEND1');
    assert.equal(loc.get('intent'), 'leaks');
    assert.equal(loc.get('hook'), 'dates');

    const ok = new URLSearchParams({ email: 'qa-form@example.com', ref: 'friend2', intentParam: 'brokers' });
    const res2 = await scansRoute(new Request('http://test.local/api/scans', { method: 'POST', body: ok, headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-forwarded-for': '10.4.1.2' } }));
    assert.equal(res2.status, 303);
    const id = /^\/s\/([^/]+)\/scan$/.exec(res2.headers.get('location')!)![1];
    const s = (await scanRow(id))!;
    assert.deepEqual([s.ref, s.intent, s.concern], ['FRIEND2', 'brokers', 'safety']);
  });

  test('POST /api/scans (JSON) returns the id', async () => {
    newVisitor();
    const res = await scansRoute(jsonRequest('http://test.local/api/scans', { email: 'qa-json@example.com', ref: 'r1' }));
    const { id } = await res.json();
    assert.equal((await scanRow(id))!.ref, 'R1');
  });
});

describe('lib/intents', () => {
  test('resolveIntentParam: params and the intent-id aliases', () => {
    assert.equal(resolveIntentParam('date')!.intent, 'before_date');
    assert.equal(resolveIntentParam('before_date')!.param, 'date');
    assert.equal(resolveIntentParam('recruiter_check')!.param, 'recruiter');
    assert.equal(resolveIntentParam('check_myself')!.param, 'self');
    assert.equal(resolveIntentParam('old_photos')!.param, 'old');
    assert.equal(resolveIntentParam('brokers')!.intent, 'brokers');
    for (const v of [null, undefined, '', 'nope', 'DATE', '__proto__']) assert.equal(resolveIntentParam(v as any), null);
  });

  test('every param maps to a known intent and has copy and three scope lines', () => {
    const ids = new Set(INTENTS.map((i) => i.id));
    for (const p of ['date', 'recruiter', 'scam', 'self', 'old', 'photos', 'accounts', 'leaks', 'chats', 'brokers']) {
      const m = resolveIntentParam(p)!;
      assert.ok(ids.has(m.intent), p);
      assert.ok(m.headline && m.sub && m.cta, p);
      assert.deepEqual([...m.scope].sort(), ['accounts', 'photos', 'records'], p);
    }
  });

  test('intentToConcern', () => {
    assert.equal(intentToConcern('before_date'), 'dating');
    assert.equal(intentToConcern('recruiter_check'), 'job');
    assert.equal(intentToConcern('brokers'), 'safety');
    assert.equal(intentToConcern(null, 'scam'), 'safety');
    assert.equal(intentToConcern('check_myself', 'self'), null);
    assert.equal(intentToConcern(undefined, undefined), null);
  });

  test('focusOf: only the five focused ads, never inherited object keys', () => {
    for (const f of ['photos', 'accounts', 'leaks', 'chats', 'brokers']) assert.equal(focusOf(f), f);
    for (const f of ['date', 'toString', 'constructor', '', null]) assert.equal(focusOf(f as any), null);
    for (const f of Object.values(FOCUS)) assert.equal(new Set(f.order).size, 6);
  });
});

describe('lib/track and POST /api/track', () => {
  test('track stores the event with the visitor flags, and never throws', async () => {
    await track('x'.repeat(100), { visitorId: 'vis_t1', scanId: 's_t1' }, { a: 1 });
    const ev = (await q1(`select * from events where scan_id = 's_t1'`))!;
    assert.equal(ev.name.length, 64);
    assert.deepEqual(ev.props, { a: 1 });
    assert.deepEqual(ev.flags, getFlags('vis_t1'));
    await track('no_visitor', {});
    assert.equal((await q1(`select flags from events where name = 'no_visitor'`))!.flags, null);
    const circular: any = {};
    circular.self = circular;
    await track('bad_props', {}, circular); // JSON.stringify throws inside: swallowed
  });

  test('only allowed names, with the cookie visitor', async () => {
    const v = newVisitor();
    assert.equal((await trackRoute(jsonRequest('http://test.local/api/track', { name: 'drop_table' }))).status, 400);
    assert.equal((await trackRoute(jsonRequest('http://test.local/api/track', { nope: 1 }))).status, 400);
    const ok = await trackRoute(jsonRequest('http://test.local/api/track', { name: 'share_click', scanId: 's_tr', props: { via: 'x' } }));
    assert.equal(ok.status, 200);
    const ev = (await q1(`select * from events where scan_id = 's_tr'`))!;
    assert.deepEqual([ev.name, ev.visitor_id, ev.props.via], ['share_click', v, 'x']);
  });
});

describe('lib/referral', () => {
  beforeEach(() => resetStripe());

  test('referrerFor: a real code of someone else, never yourself', async () => {
    const referrer = await insertUser({ referral_code: `RC${process.pid}A` });
    assert.equal(await referrerFor({ ref: `RC${process.pid}A`, user_id: null, visitor_id: 'v' }), referrer.id);
    assert.equal(await referrerFor({ ref: `RC${process.pid}A`, user_id: referrer.id, visitor_id: 'v' }), null);
    assert.equal(await referrerFor({ ref: 'UNKNOWN', user_id: null, visitor_id: 'v' }), null);
    assert.equal(await referrerFor({ ref: null, user_id: null, visitor_id: 'v' }), null);
  });

  async function setup(refSku = 'basic') {
    const code = `RC${process.pid}${Math.random().toString(36).slice(2, 7)}`.toUpperCase();
    const referrer = await insertUser({ referral_code: code, stripe_customer_id: 'cus_ref' });
    const refSub = await insertSubscription({ user_id: referrer.id, sku: refSku, status: 'active' });
    const friend = await insertUser({ stripe_customer_id: 'cus_friend' });
    const scan = await insertScan({ ref: code, user_id: friend.id });
    const friendSub = `sub_friend_${code}`;
    await insertPurchase({ user_id: friend.id, scan_id: scan.id, stripe_subscription_id: friendSub, status: 'paid' });
    onStripe('customers.retrieve', (id) => ({ id, invoice_settings: { default_payment_method: `pm_${id}` } }));
    onStripe('paymentMethods.retrieve', (id) => ({ id, card: { fingerprint: `fp_${id}` } }));
    onStripe('coupons.retrieve', (id) => ({ id }));
    onStripe('subscriptions.retrieve', (id) => stripeSub(id, { discounts: [] }));
    onStripe('subscriptions.update', (id, body) => ({ id, ...body }));
    return { referrer, refSub, friendSub, scan };
  }

  test("the friend's first renewal gives the referrer's monthly plan one free month, once", async () => {
    const { refSub, friendSub } = await setup('basic');
    await rewardOnFirstRenewal(friendSub);
    await rewardOnFirstRenewal(friendSub);
    const updates = mutatingCalls();
    assert.equal(updates.length, 1);
    assert.equal(updates[0].name, 'subscriptions.update');
    assert.equal(updates[0].args[0], refSub.stripe_subscription_id);
    assert.deepEqual(updates[0].args[1], { discounts: [{ coupon: 'selfscan_referral_free_month_v1' }] });
    assert.ok(!stripeCalls().some((c) => c.name.startsWith('refunds') || c.name === 'subscriptions.cancel'));
  });

  test('never on a yearly plan (100% off would be a free year)', async () => {
    const { friendSub } = await setup('basic_year');
    await rewardOnFirstRenewal(friendSub);
    assert.deepEqual(mutatingCalls(), []);
  });

  test('the same card on both sides is the same person: no reward', async () => {
    const { friendSub } = await setup('basic');
    onStripe('paymentMethods.retrieve', (id) => ({ id, card: { fingerprint: 'fp_same' } }));
    await rewardOnFirstRenewal(friendSub);
    assert.deepEqual(mutatingCalls(), []);
  });

  test('a refunded friend purchase earns nothing', async () => {
    const { friendSub } = await setup('basic');
    await q('update purchases set refunded_at = now() where stripe_subscription_id = $1', [friendSub]);
    await rewardOnFirstRenewal(friendSub);
    assert.deepEqual(stripeCalls(), []);
  });
});
