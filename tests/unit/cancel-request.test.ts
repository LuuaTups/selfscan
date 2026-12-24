// Cancelling is by request only (app/api/cancel-request, lib/cancel-requests.ts): the request is stored and the owner emailed.
// Nothing a customer can trigger cancels or refunds a paid subscription in Stripe.
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { POST as cancelRequest } from '@/app/api/cancel-request/route';
import { POST as oldCancel, GET as oldCancelGet } from '@/app/api/account/cancel/route';
import { POST as deleteAccount } from '@/app/api/account/delete/route';
import { OWNER_EMAIL, confirmToCustomer, matchSubscription, recordCancelRequest } from '@/lib/cancel-requests';
import { setUserSession } from '@/lib/session';
import { captureEmails, flushAfter, insertScan, insertSubscription, insertUser, jsonRequest, mutatingCalls, onStripe, q, q1, resetStripe, setCookies, stripeCalls, stripeSub, type SentEmail } from '../helpers';

let sent: SentEmail[] = [];
beforeEach(async () => {
  await flushAfter(); // whatever an earlier test left queued goes to that test's mailbox, not this one's
  resetStripe();
  setCookies({ vid: 'vis_cancel' });
  sent = captureEmails();
});
const post = (body: unknown, ip?: string) => cancelRequest(jsonRequest('http://test.local/api/cancel-request', body, { ip }));
const requestsFor = (email: string) => q('select * from cancel_requests where lower(email) = $1 order by created_at', [email]);

describe('POST /api/cancel-request', () => {
  test('stores the request with the matched subscription, emails owner and customer, and never calls Stripe', async () => {
    const user = await insertUser({ email: 'QA-Cancel1@example.com', stripe_customer_id: 'cus_c1' });
    const sub = await insertSubscription({ user_id: user.id, status: 'active' });
    const res = await post({ email: ' qa-cancel1@EXAMPLE.com ', reason: 'Too expensive', source: '/account' }, '10.9.9.1');
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });

    const [r] = await requestsFor('qa-cancel1@example.com');
    assert.equal(r.email, 'qa-cancel1@example.com');
    assert.equal(r.stripe_subscription_id, sub.stripe_subscription_id);
    assert.equal(r.stripe_customer_id, 'cus_c1');
    assert.equal(r.user_id, user.id);
    assert.equal(r.subscription_status, 'active');
    assert.equal(r.reason, 'Too expensive');
    assert.equal(r.source, '/account');
    assert.equal(r.status, 'open');
    assert.equal(r.ip, '10.9.9.1');

    assert.equal(sent.length, 0, 'emails go out after the response');
    await flushAfter();
    assert.deepEqual(sent.map((m) => m.to).sort(), [OWNER_EMAIL, 'qa-cancel1@example.com'].sort());
    const owner = sent.find((m) => m.to === OWNER_EMAIL)!;
    assert.match(owner.subject, /Cancellation request: qa-cancel1@example\.com/);
    assert.ok(owner.html.includes(sub.stripe_subscription_id));
    assert.match(owner.html, /by hand in Stripe/);

    assert.deepEqual(stripeCalls(), [], 'no Stripe call of any kind');
    assert.equal((await q1('select status from subscriptions where stripe_subscription_id = $1', [sub.stripe_subscription_id]))!.status, 'active');
  });

  test('the same answer when nothing matches; the request is still stored, with no subscription', async () => {
    const res = await post({ email: 'qa-nobody@example.com' });
    assert.deepEqual(await res.json(), { ok: true });
    const [r] = await requestsFor('qa-nobody@example.com');
    assert.equal(r.stripe_subscription_id, null);
    assert.equal(r.source, '/cancel', 'anything but /account counts as /cancel');
    await flushAfter();
    assert.match(sent.find((m) => m.to === OWNER_EMAIL)!.html, /No match found/);
    assert.deepEqual(stripeCalls(), []);
  });

  test('validation: no body, bad email', async () => {
    assert.equal((await cancelRequest(new Request('http://test.local/x', { method: 'POST', body: 'nope' }))).status, 400);
    const r = await post({ email: 'not-an-email' });
    assert.equal(r.status, 400);
    assert.match((await r.json()).error, /email/);
  });

  test('honeypot: answers ok, stores and sends nothing', async () => {
    const res = await post({ email: 'qa-bot@example.com', website: 'http://spam' });
    assert.deepEqual(await res.json(), { ok: true });
    assert.equal((await requestsFor('qa-bot@example.com')).length, 0);
    await flushAfter();
    assert.equal(sent.length, 0);
  });

  test('rate limits: 3 a day per address, 5 an hour per IP', async () => {
    for (let i = 0; i < 3; i++) assert.equal((await post({ email: 'qa-limit@example.com' })).status, 200);
    assert.equal((await post({ email: 'qa-limit@example.com' })).status, 429);
    assert.equal((await requestsFor('qa-limit@example.com')).length, 3);
    for (let i = 0; i < 5; i++) assert.equal((await post({ email: `qa-ip${i}@example.com` }, '10.77.0.1')).status, 200);
    assert.equal((await post({ email: 'qa-ip9@example.com' }, '10.77.0.1')).status, 429);
  });

  test('the reason is trimmed and capped at 1000 characters', async () => {
    await post({ email: 'qa-long@example.com', reason: `  ${'x'.repeat(5000)}  ` });
    assert.equal((await requestsFor('qa-long@example.com'))[0].reason.length, 1000);
    await post({ email: 'qa-blank@example.com', reason: '   ' });
    assert.equal((await requestsFor('qa-blank@example.com'))[0].reason, null);
  });

  test('the customer confirmation goes out at most once a day per address; the owner hears about every request', async () => {
    await post({ email: 'qa-twice@example.com' });
    await flushAfter();
    await post({ email: 'qa-twice@example.com' });
    await flushAfter();
    assert.equal(sent.filter((m) => m.to === 'qa-twice@example.com').length, 1);
    assert.equal(sent.filter((m) => m.to === OWNER_EMAIL).length, 2);
  });

  test('a failing mail server does not fail the request', async () => {
    (globalThis as any).__fetchHandler = async () => new Response('down', { status: 503 });
    const res = await post({ email: 'qa-mailfail@example.com' });
    assert.equal(res.status, 200);
    await flushAfter();
    assert.equal((await requestsFor('qa-mailfail@example.com')).length, 1);
  });
});

describe('lib/cancel-requests', () => {
  test('matchSubscription: by account email, by scan email, live ones first', async () => {
    const u = await insertUser({ email: 'qa-match@example.com' });
    await insertSubscription({ user_id: u.id, status: 'canceled', stripe_subscription_id: 'sub_old_m' });
    await insertSubscription({ user_id: u.id, status: 'active', stripe_subscription_id: 'sub_live_m' });
    assert.equal((await matchSubscription('QA-MATCH@example.com', null))!.subscriptionId, 'sub_live_m');

    const u2 = await insertUser();
    const scan = await insertScan({ user_id: u2.id, name: 'qa-scanned@example.com' });
    await insertSubscription({ user_id: u2.id, scan_id: scan.id, status: 'active', stripe_subscription_id: 'sub_scan_m' });
    assert.equal((await matchSubscription('qa-scanned@example.com', null))!.subscriptionId, 'sub_scan_m');
    assert.equal(await matchSubscription('qa-nomatch@example.com', null), null);
  });

  test('recordCancelRequest only inserts a row', async () => {
    const r = await recordCancelRequest({ email: 'qa-rec@example.com', source: '/cancel', reason: null, ip: null, match: null });
    assert.match(r.id, /^cr_/);
    assert.ok(r.createdAt instanceof Date);
    assert.equal((await requestsFor('qa-rec@example.com')).length, 1);
    assert.deepEqual(stripeCalls(), []);
  });

  test('confirmToCustomer marks the request emailed', async () => {
    const r = await recordCancelRequest({ email: 'qa-conf@example.com', source: '/cancel', reason: null, ip: null, match: null });
    await confirmToCustomer(r.id, 'qa-conf@example.com');
    assert.equal((await requestsFor('qa-conf@example.com'))[0].customer_emailed, true);
    assert.equal(sent.length, 1);
  });
});

describe('no other way to cancel', () => {
  test('the old /api/account/cancel endpoint is gone (410) and calls nothing', async () => {
    assert.equal((await oldCancel()).status, 410);
    assert.equal((await oldCancelGet()).status, 410);
    assert.deepEqual(stripeCalls(), []);
  });

  test('deleting the account files a request for a paid live subscription instead of cancelling it', async () => {
    const user = await insertUser({ email: 'qa-del@example.com', stripe_customer_id: 'cus_del' });
    await insertSubscription({ user_id: user.id, status: 'active', stripe_subscription_id: 'sub_del_live' });
    await setUserSession(user.id);
    onStripe('subscriptions.list', () => ({ data: [stripeSub('sub_del_live'), stripeSub('sub_del_unpaid', { status: 'incomplete' })] }));
    onStripe('subscriptions.cancel', (id) => stripeSub(id, { status: 'canceled' }));
    const res = await deleteAccount(jsonRequest('http://test.local/api/account/delete', {}));
    assert.deepEqual(await res.json(), { ok: true, cancelRequested: true });
    // Only the unpaid checkout is ended; the paid one is not touched.
    assert.deepEqual(mutatingCalls().map((c) => [c.name, c.args[0]]), [['subscriptions.cancel', 'sub_del_unpaid']]);
    const [r] = await requestsFor('qa-del@example.com');
    assert.equal(r.stripe_subscription_id, 'sub_del_live');
    assert.equal(r.source, 'account_deleted');
    assert.equal((await q1('select status from subscriptions where stripe_subscription_id = $1', ['sub_del_live']))!.status, 'active');
    // The billing rows stay, so the webhook still recognises the subscription as ours; the person's details are gone.
    const u = (await q1('select email, provider from users where id = $1', [user.id]))!;
    assert.deepEqual([u.email, u.provider], [null, 'deleted']);
  });
});
