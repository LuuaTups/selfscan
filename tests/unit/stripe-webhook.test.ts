// The Stripe webhook (app/api/stripe/webhook/route.ts) against genuinely signed payloads and a recording Stripe stub.
// The rule under test: subscription lifecycle events (created / updated / deleted) and renewals only ever READ from Stripe and
// mirror the state into our table. Nothing there cancels, refunds, pauses or changes a subscription.
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import Stripe from 'stripe';
import { POST } from '@/app/api/stripe/webhook/route';
import { insertPurchase, insertScan, insertSubscription, insertUser, mutatingCalls, onStripe, q1, resetStripe, stripeCalls, stripeSub } from '../helpers';

const SECRET = 'whsec_unit_test';
process.env.STRIPE_WEBHOOK_SECRET = SECRET;

let evSeq = 0;
function event(type: string, object: Record<string, unknown>) {
  return { id: `evt_${++evSeq}`, object: 'event', api_version: '2025-01-01', created: Math.floor(Date.now() / 1000), type, data: { object }, livemode: false, pending_webhooks: 1, request: null };
}
async function deliver(type: string, object: Record<string, unknown>, opts: { signature?: string } = {}) {
  const payload = JSON.stringify(event(type, object));
  const signature = opts.signature ?? (Stripe as any).webhooks.generateTestHeaderString({ payload, secret: SECRET });
  const res = await POST(new Request('http://test.local/api/stripe/webhook', { method: 'POST', body: payload, headers: { 'stripe-signature': signature } }));
  return { status: res.status, body: await res.json() };
}

async function activeSubscription() {
  const user = await insertUser({ stripe_customer_id: 'cus_test' });
  const sub = await insertSubscription({ user_id: user.id, status: 'active' });
  return { user, sub, id: sub.stripe_subscription_id as string };
}
const row = (id: string) => q1('select * from subscriptions where stripe_subscription_id = $1', [id]);

beforeEach(() => resetStripe());

describe('signature', () => {
  test('a bad signature is rejected with 400 and nothing is read or changed', async () => {
    const { id } = await activeSubscription();
    const r = await deliver('customer.subscription.deleted', stripeSub(id, { status: 'canceled' }), { signature: 't=1,v1=deadbeef' });
    assert.equal(r.status, 400);
    assert.deepEqual(stripeCalls(), []);
    assert.equal((await row(id))!.status, 'active');
  });

  test('without a webhook secret configured it answers 500 (so Stripe retries) and does nothing', async () => {
    delete process.env.STRIPE_WEBHOOK_SECRET;
    try {
      const { id } = await activeSubscription();
      const r = await deliver('customer.subscription.updated', stripeSub(id));
      assert.equal(r.status, 500);
      assert.deepEqual(stripeCalls(), []);
    } finally {
      process.env.STRIPE_WEBHOOK_SECRET = SECRET;
    }
  });
});

describe('subscription lifecycle events never cancel or refund', () => {
  test('customer.subscription.created is acknowledged and touches nothing', async () => {
    const { id } = await activeSubscription();
    const r = await deliver('customer.subscription.created', stripeSub(id));
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { received: true });
    assert.deepEqual(stripeCalls(), []);
    assert.equal((await row(id))!.status, 'active');
  });

  test('customer.subscription.updated re-reads the subscription and mirrors it; it stays active', async () => {
    const { id } = await activeSubscription();
    const end = Math.floor(Date.now() / 1000) + 200 * 86400;
    onStripe('subscriptions.retrieve', (sid) => stripeSub(sid, { items: { data: [{ current_period_end: end, price: { lookup_key: 'selfscan_basic_year_099_usd_v3' } }] } }));
    // The event body says canceled: the handler must not trust it, only what Stripe returns on a fresh read.
    const r = await deliver('customer.subscription.updated', stripeSub(id, { status: 'canceled' }));
    assert.equal(r.status, 200);
    assert.deepEqual(stripeCalls().map((c) => c.name), ['subscriptions.retrieve']);
    assert.equal(stripeCalls()[0].args[0], id);
    assert.deepEqual(mutatingCalls(), []);
    const s = (await row(id))!;
    assert.equal(s.status, 'active');
    assert.equal(s.cancel_at_period_end, false);
    assert.equal(Math.round(new Date(s.current_period_end).getTime() / 1000), end);
    assert.equal(s.sku, 'basic_year');
  });

  test('a cancellation scheduled in Stripe is recorded, not acted on: the subscription stays active until it ends', async () => {
    const { id } = await activeSubscription();
    const at = Math.floor(Date.now() / 1000) + 30 * 86400;
    onStripe('subscriptions.retrieve', (sid) => stripeSub(sid, { cancel_at_period_end: true, cancel_at: at }));
    const r = await deliver('customer.subscription.updated', stripeSub(id, { cancel_at_period_end: true }));
    assert.equal(r.status, 200);
    assert.deepEqual(mutatingCalls(), []);
    const s = (await row(id))!;
    assert.equal(s.status, 'active');
    assert.equal(s.cancel_at_period_end, true);
    assert.equal(Math.round(new Date(s.cancel_at).getTime() / 1000), at);
  });

  test('past_due after a failed renewal is mirrored; nothing is cancelled', async () => {
    const { id } = await activeSubscription();
    onStripe('subscriptions.retrieve', (sid) => stripeSub(sid, { status: 'past_due' }));
    await deliver('customer.subscription.updated', stripeSub(id, { status: 'past_due' }));
    assert.deepEqual(mutatingCalls(), []);
    assert.equal((await row(id))!.status, 'past_due');
  });

  test('customer.subscription.deleted only mirrors what Stripe says (no cancel call of its own, no refund)', async () => {
    const { id } = await activeSubscription();
    onStripe('subscriptions.retrieve', (sid) => stripeSub(sid, { status: 'canceled' }));
    const r = await deliver('customer.subscription.deleted', stripeSub(id, { status: 'canceled' }));
    assert.equal(r.status, 200);
    assert.deepEqual(stripeCalls().map((c) => c.name), ['subscriptions.retrieve']);
    assert.deepEqual(mutatingCalls(), []);
    assert.equal((await row(id))!.status, 'canceled');
  });

  test('a deleted event that Stripe contradicts (the subscription is still active) leaves it active', async () => {
    const { id } = await activeSubscription();
    onStripe('subscriptions.retrieve', (sid) => stripeSub(sid));
    await deliver('customer.subscription.deleted', stripeSub(id, { status: 'canceled' }));
    assert.deepEqual(mutatingCalls(), []);
    assert.equal((await row(id))!.status, 'active');
  });

  test("another business's subscription on the shared account is not even read", async () => {
    const r = await deliver('customer.subscription.updated', stripeSub('sub_not_ours'));
    assert.equal(r.status, 200);
    assert.deepEqual(stripeCalls(), []);
    assert.equal(await row('sub_not_ours'), null);
  });

  test('a Stripe read error answers 500 so Stripe retries, and still changes nothing', async () => {
    const { id } = await activeSubscription();
    onStripe('subscriptions.retrieve', () => {
      throw new Error('stripe down');
    });
    const r = await deliver('customer.subscription.updated', stripeSub(id));
    assert.equal(r.status, 500);
    assert.deepEqual(mutatingCalls(), []);
    assert.equal((await row(id))!.status, 'active');
  });

  test('the same event delivered twice gives the same result', async () => {
    const { id } = await activeSubscription();
    onStripe('subscriptions.retrieve', (sid) => stripeSub(sid));
    for (let i = 0; i < 2; i++) assert.equal((await deliver('customer.subscription.updated', stripeSub(id))).status, 200);
    assert.deepEqual(mutatingCalls(), []);
    assert.equal((await row(id))!.status, 'active');
  });
});

describe('renewals and failed payments never cancel', () => {
  test('invoice.paid for a renewal re-syncs the subscription; no mutation', async () => {
    const { id } = await activeSubscription();
    onStripe('subscriptions.retrieve', (sid) => stripeSub(sid));
    onStripe('invoices.list', () => ({ data: [{ billing_reason: 'subscription_cycle', status: 'paid' }, { billing_reason: 'subscription_create', status: 'paid' }] }));
    const r = await deliver('invoice.paid', { id: 'in_1', object: 'invoice', billing_reason: 'subscription_cycle', parent: { subscription_details: { subscription: id } } });
    assert.equal(r.status, 200);
    assert.deepEqual(mutatingCalls(), []);
    assert.equal((await row(id))!.status, 'active');
  });

  test('invoice.payment_failed and invoice.upcoming are acknowledged without any Stripe call', async () => {
    const { id } = await activeSubscription();
    for (const type of ['invoice.payment_failed', 'invoice.upcoming']) {
      const r = await deliver(type, { id: 'in_2', object: 'invoice', parent: { subscription_details: { subscription: id } } });
      assert.equal(r.status, 200);
    }
    assert.deepEqual(stripeCalls(), []);
    assert.equal((await row(id))!.status, 'active');
  });

  test('a failed renewal payment (billing_reason subscription_cycle) never cancels', async () => {
    const { id, user } = await activeSubscription();
    await insertPurchase({ user_id: user.id, stripe_subscription_id: id, status: 'pending', failures: 5 });
    onStripe('invoicePayments.list', () => ({ data: [{ invoice: 'in_3' }] }));
    onStripe('invoices.retrieve', () => ({ id: 'in_3', billing_reason: 'subscription_cycle', parent: { subscription_details: { subscription: id } } }));
    const r = await deliver('payment_intent.payment_failed', { id: 'pi_fail', object: 'payment_intent' });
    assert.equal(r.status, 200);
    assert.deepEqual(mutatingCalls(), []);
    assert.equal((await row(id))!.status, 'active');
  });

  test('card-testing guard: even after 3 declines at checkout, an ACTIVE subscription is not cancelled', async () => {
    const { id, user } = await activeSubscription();
    const p = await insertPurchase({ user_id: user.id, stripe_subscription_id: id, status: 'pending', failures: 2 });
    onStripe('invoicePayments.list', () => ({ data: [{ invoice: 'in_4' }] }));
    onStripe('invoices.retrieve', () => ({ id: 'in_4', billing_reason: 'subscription_create', parent: { subscription_details: { subscription: id } } }));
    onStripe('subscriptions.retrieve', (sid) => stripeSub(sid));
    const r = await deliver('payment_intent.payment_failed', { id: 'pi_fail2', object: 'payment_intent' });
    assert.equal(r.status, 200);
    assert.deepEqual(mutatingCalls(), []);
    assert.equal((await q1('select status, failures from purchases where id = $1', [p.id]))!.status, 'pending');
  });

  test('card-testing guard: an incomplete checkout subscription is cancelled only on the third decline', async () => {
    const user = await insertUser();
    const scan = await insertScan();
    const p = await insertPurchase({ user_id: user.id, scan_id: scan.id, stripe_subscription_id: 'sub_incomplete', status: 'pending', failures: 0 });
    onStripe('invoicePayments.list', () => ({ data: [{ invoice: 'in_5' }] }));
    onStripe('invoices.retrieve', () => ({ id: 'in_5', billing_reason: 'subscription_create', parent: { subscription_details: { subscription: 'sub_incomplete' } } }));
    onStripe('subscriptions.retrieve', (sid) => stripeSub(sid, { status: 'incomplete' }));
    onStripe('subscriptions.cancel', (sid) => stripeSub(sid, { status: 'canceled' }));
    for (let i = 1; i <= 2; i++) {
      await deliver('payment_intent.payment_failed', { id: `pi_d${i}`, object: 'payment_intent' });
      assert.deepEqual(mutatingCalls(), [], `not after decline ${i}`);
    }
    await deliver('payment_intent.payment_failed', { id: 'pi_d3', object: 'payment_intent' });
    assert.deepEqual(mutatingCalls().map((c) => [c.name, c.args[0]]), [['subscriptions.cancel', 'sub_incomplete']]);
    assert.equal((await q1('select status from purchases where id = $1', [p.id]))!.status, 'abandoned');
  });

  test('payment_intent.succeeded without our purchase id is ignored', async () => {
    const r = await deliver('payment_intent.succeeded', { id: 'pi_other', object: 'payment_intent', metadata: {} });
    assert.equal(r.status, 200);
    assert.deepEqual(stripeCalls(), []);
  });

  test("a refund or dispute of someone else's payment on the shared account touches nothing", async () => {
    onStripe('invoicePayments.list', () => ({ data: [] }));
    onStripe('refunds.list', () => ({ data: [] }));
    assert.equal((await deliver('charge.dispute.created', { id: 'dp_1', object: 'dispute', payment_intent: 'pi_foreign' })).status, 200);
    assert.equal((await deliver('charge.refunded', { id: 'ch_1', object: 'charge', refunded: true, payment_intent: 'pi_foreign' })).status, 200);
    assert.equal((await deliver('radar.early_fraud_warning.created', { id: 'efw_1', object: 'radar.early_fraud_warning', actionable: true, payment_intent: 'pi_foreign' })).status, 200);
    assert.deepEqual(mutatingCalls(), []);
  });
});
