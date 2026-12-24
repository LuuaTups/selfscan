import 'server-only';
import type Stripe from 'stripe';
import { q, q1 } from './db';
import { adminAlert } from './alert';
import { id } from './ids';
import { ensureCustomer, first50Failed, statementDescriptor, stripe, yearlyPriceId } from './stripe';
import { CURRENCY, FIRST50, PRICES, REMOVAL_ONCE, REMOVAL_PACK, SKU_META, YEARLY, type Sku } from './config';
import { WITHDRAWAL_WAIVER, renewalDate, renewalTerms } from './consent';
import { type ScanRow } from './scans';
import { deepScan } from './scanjob';
import { isEmail, personName } from './target';
import type { User } from './session';

type PurchaseRow = {
  id: string;
  user_id: string;
  scan_id: string | null;
  kind: 'checkout' | 'upsell';
  items: Sku[] | string;
  stripe_payment_intent_id: string | null;
  stripe_subscription_id: string | null;
  status: string;
  amount: number;
  currency: string;
  refunded_at: string | null;
};

const parseItems = (i: Sku[] | string): Sku[] => (typeof i === 'string' ? JSON.parse(i) : i);
const idOf = (x: string | { id: string } | null | undefined) => (x == null ? null : typeof x === 'string' ? x : x.id);

function clientSecretOf(sub: Stripe.Subscription): string | null {
  const inv = sub.latest_invoice as Stripe.Invoice | null;
  return inv?.confirmation_secret?.client_secret ?? null;
}

/** The renewal terms exactly as charged — stored with the purchase as the buyer's consent record. */
export const consentText = (today = new Date(), intro = false) => renewalTerms({ renewsOn: renewalDate(today), descriptor: statementDescriptor(), intro });

/**
 * The terms the buyer saw, if they are the ones we are about to charge — otherwise null (never charge on those).
 * The renewal date is written in the buyer's time zone, so "today" may be a day off from the server's.
 */
export function agreedTerms(shown: unknown, intro = false): string | null {
  const now = Date.now();
  return [0, -1, 1].map((days) => consentText(new Date(now + days * 86_400_000), intro)).find((t) => t === shown) ?? null;
}

const NOT_CONFIRMED = 'The price could not be confirmed, so nothing was charged. Please try again later.';

/** The first-year offer can't be charged as shown. Nothing was taken; the buyer goes back to the flat price and decides again. */
export class OfferUnavailable extends Error {}

/** Set once Stripe has refused Link on this account (not activated): every checkout after that is card only. */
let linkRejected = false;
/** The ways to pay a checkout's first invoice. Link saves a card for people without Apple Pay or Google Pay. */
export const checkoutMethodTypes = (): string[] => (linkRejected ? ['card'] : ['card', 'link']);
const isLinkRejected = (e: any) =>
  !linkRejected && e?.type === 'StripeInvalidRequestError' && /payment_method_types|payment_settings/.test(`${e?.param ?? ''} ${e?.message ?? ''}`) && /\blink\b/i.test(String(e?.message ?? ''));

/**
 * A retry on the same report (a declined card, a second tap, the offer applied): the unfinished subscription from the last
 * attempt is handed out again instead of a second one, when it can still be paid exactly as shown now — same offer, same
 * amount, and its payment still waiting for a card. Otherwise null, and the caller retires it and starts a fresh one.
 */
export async function reuseCheckout(opts: {
  purchase: { id: string; amount: number };
  sub: Stripe.Subscription;
  user: User;
  intro: boolean;
  consent: string;
  consentIp?: string;
  email?: string | null;
}): Promise<{ purchaseId: string; clientSecret: string; amount: number; reused: true } | null> {
  const { purchase, sub, intro } = opts;
  const amount = intro ? FIRST50.amount : YEARLY.amount;
  if (sub.status !== 'incomplete') return null;
  if ((sub.metadata?.offer === FIRST50.coupon) !== intro) return null; // the offer was applied or dropped since
  if (purchase.amount !== amount) return null;
  const invoice = typeof sub.latest_invoice === 'object' ? sub.latest_invoice : null;
  if (!invoice || invoice.total !== amount || invoice.currency !== YEARLY.currency || invoice.status !== 'open') return null;
  const clientSecret = clientSecretOf(sub);
  if (!clientSecret) return null;
  const s = stripe();
  let piId: string | null = null;
  try {
    const pays = await s.invoicePayments.list({ invoice: invoice.id!, limit: 3 });
    piId = idOf(pays.data.find((x) => x.status === 'open')?.payment?.payment_intent as any) ?? idOf(pays.data[0]?.payment?.payment_intent as any);
  } catch {}
  piId ??= clientSecret.split('_secret_')[0] || null;
  if (!piId) return null;
  const pi = await s.paymentIntents.retrieve(piId).catch(() => null);
  if (!pi || pi.client_secret !== clientSecret) return null;
  // A declined card or a dropped 3-D Secure check puts it back here; anything else (succeeded, processing, canceled, waiting on the bank) is never reused.
  if (pi.status !== 'requires_payment_method' || pi.amount !== amount || pi.currency !== YEARLY.currency) return null;
  // Made before Link was offered: the form would let them choose a way this payment can't take.
  if (!checkoutMethodTypes().every((t) => pi.payment_method_types.includes(t))) return null;
  // The consent record follows the terms that are on screen for this tap.
  const got = await q(
    `update purchases set consent_text = $2, consent_at = now(), consent_ip = $3, withdrawal_waived = true, withdrawal_text = $4, withdrawal_waived_at = now()
      where id = $1 and status = 'pending' returning id`,
    [purchase.id, opts.consent, opts.consentIp ?? null, WITHDRAWAL_WAIVER],
  );
  if (!got.length) return null;
  if (opts.email) await ensureCustomer(opts.user, opts.email).catch(() => {});
  return { purchaseId: purchase.id, clientSecret, amount, reused: true };
}

/** Paywall checkout: one yearly subscription with one line, at the one price, or with FIRST50 off its first year. No schedule, no add-ons. */
export async function createCheckout(opts: { scan: ScanRow; user: User; consent: string; /** they ticked the withdrawal box; the route refuses a checkout without it */ withdrawalWaived: true; /** with the first-year offer (the route has checked that it is theirs and that it works) */ intro?: boolean; consentIp?: string; email?: string | null }) {
  const { scan, user, consent, intro = false } = opts;
  const items: Sku[] = ['basic_year'];
  const amount = intro ? FIRST50.amount : YEARLY.amount;
  const price = await yearlyPriceId().catch((e) => {
    console.error('[checkout]', String(e));
    throw new Error(NOT_CONFIRMED);
  });
  const customer = await ensureCustomer(user, opts.email);
  const purchaseId = id('pur');
  const s = stripe();

  const create = (types: string[]) =>
    s.subscriptions.create({
      customer,
      items: [{ price, quantity: 1 }],
      ...(intro ? { discounts: [{ coupon: FIRST50.coupon }] } : {}),
      payment_behavior: 'default_incomplete',
      // Card (Apple Pay and Google Pay are cards) and Link. Same list as allowedPaymentMethodTypes in Paywall.tsx.
      payment_settings: { save_default_payment_method: 'on_subscription', payment_method_types: types },
      expand: ['latest_invoice.confirmation_secret'],
      metadata: { purchase_id: purchaseId, scan_id: scan.id, user_id: user.id, items: items.join(','), ...(intro ? { offer: FIRST50.coupon } : {}) },
    });
  const sub = await create(checkoutMethodTypes())
    .catch((e: any) => {
      // Link isn't active on this Stripe account: card only from now on, so card payments never break.
      if (!isLinkRejected(e)) throw e;
      console.error('[checkout] Link rejected by Stripe, using card only:', e?.message);
      linkRejected = true;
      return create(checkoutMethodTypes());
    })
    .catch((e: any) => {
      if (!intro || e?.param?.startsWith?.('discounts') !== true) throw e;
      first50Failed(); // the coupon was deleted or used up since it was checked
      throw new OfferUnavailable();
    });
  // The invoice must be exactly the price on screen. If anything in Stripe changes it (a customer discount, tax), stop before anyone pays.
  // (total, not amount_due: a customer's credit balance may lower what is due.)
  const invoice = sub.latest_invoice as Stripe.Invoice | null;
  if (invoice?.total !== amount || invoice.currency !== YEARLY.currency) {
    console.error(`[checkout] Stripe invoice is ${invoice?.total} ${invoice?.currency}, expected ${amount} ${YEARLY.currency}`);
    await s.subscriptions.cancel(sub.id).catch(() => {});
    if (intro) {
      first50Failed();
      throw new OfferUnavailable();
    }
    throw new Error(NOT_CONFIRMED);
  }
  await q(
    `insert into purchases (id, user_id, scan_id, kind, items, amount, currency, stripe_subscription_id, status, consent_text, consent_at, consent_ip,
                            withdrawal_waived, withdrawal_text, withdrawal_waived_at)
     values ($1,$2,$3,'checkout',$4::jsonb,$5,$6,$7,'pending',$8,now(),$9,$10,$11,now())`,
    [purchaseId, user.id, scan.id, JSON.stringify(items), amount, CURRENCY, sub.id, consent, opts.consentIp ?? null, opts.withdrawalWaived, WITHDRAWAL_WAIVER],
  );
  const clientSecret = clientSecretOf(sub);
  if (!clientSecret) throw new Error('Subscription has no payment to confirm');
  return { purchaseId, clientSecret, amount };
}

async function upsertSubscription(sub: Stripe.Subscription, userId: string, scanId: string | null, sku: Sku) {
  const end = sub.items.data[0]?.current_period_end;
  await q(
    `insert into subscriptions (stripe_subscription_id, user_id, scan_id, sku, status, current_period_end, cancel_at_period_end)
     values ($1,$2,$3,$4,$5,to_timestamp($6),$7)
     on conflict (stripe_subscription_id) do update set sku = excluded.sku, status = excluded.status,
       current_period_end = excluded.current_period_end, cancel_at_period_end = excluded.cancel_at_period_end`,
    [sub.id, userId, scanId, sku, sub.status, end ?? null, sub.cancel_at_period_end],
  );
}

export type SettleResult = { status: 'paid' | 'pending' | 'unknown' | 'mismatch' | 'refunded'; refunded?: boolean };

/** The Plus prices sold before. Today's "selfscan_basic_year_…" is not one of them. */
const isPlusPrice = (price: Stripe.Price | null | undefined) => /^selfscan_plus(_year)?_/.test(price?.lookup_key ?? '');

/**
 * Verifies a purchase with Stripe and grants it. Idempotent and safe to call concurrently — from the client
 * right after confirmation, from the webhook and from the report page.
 *
 * One caller at a time holds a short lease (status 'settling'); every side effect is idempotent and the final
 * status is written last. If anything throws (Stripe hiccup, restart), the lease expires and the next caller
 * redoes the work — so a grant that failed halfway is retried instead of silently skipped.
 *
 * The name on the card never matters: a paid checkout always unlocks its report. No receipt is emailed by the app.
 */
export async function settlePurchase(purchaseId: string): Promise<SettleResult> {
  const p = await q1<PurchaseRow>('select * from purchases where id = $1', [purchaseId]);
  if (!p) return { status: 'unknown' };
  if (p.status === 'paid') return { status: 'paid', refunded: !!p.refunded_at };
  if (p.status === 'refunded_mismatch') return { status: 'mismatch', refunded: true };
  if (p.status === 'refunded' || p.status === 'disputed' || p.status === 'abandoned') return { status: 'refunded' };
  const s = stripe();
  const items = parseItems(p.items);

  // 1) Read-only: is it really paid?
  let paymentIntentId = p.stripe_payment_intent_id;
  let paymentMethodId: string | null = null;
  let customerId: string | null = null;
  let subscription: Stripe.Subscription | null = null;

  if (p.stripe_subscription_id) {
    const sub = await s.subscriptions.retrieve(p.stripe_subscription_id, { expand: ['latest_invoice'] });
    subscription = sub;
    let paid = sub.status === 'active' || sub.status === 'trialing';
    // A checkout counts as paid by its first invoice — also when the subscription was cancelled since (e.g. a checkout we had
    // given up on that got paid anyway), so the payment is always granted instead of the purchase getting stuck as "pending".
    const firstInvoice = typeof sub.latest_invoice === 'object' ? sub.latest_invoice : null;
    if (!paid && p.kind === 'checkout' && firstInvoice?.status === 'paid' && firstInvoice.billing_reason === 'subscription_create') paid = true;
    // Upgrades are no longer sold; this settles one that was still open. It only counts once Stripe has applied it (pending_if_incomplete keeps the old price until paid).
    if (p.kind === 'upsell' && items.includes('plus')) paid = paid && !sub.pending_update && isPlusPrice(sub.items.data[0]?.price);
    if (!paid) return { status: 'pending' };
    paymentMethodId = idOf(sub.default_payment_method as any);
    customerId = idOf(sub.customer as any);
    const invId = typeof sub.latest_invoice === 'string' ? sub.latest_invoice : sub.latest_invoice?.id;
    if (!paymentIntentId && invId) {
      const pays = await s.invoicePayments.list({ invoice: invId, limit: 1 });
      paymentIntentId = idOf(pays.data[0]?.payment?.payment_intent as any);
    }
  } else if (paymentIntentId) {
    const pi = await s.paymentIntents.retrieve(paymentIntentId);
    if (pi.status !== 'succeeded') return { status: 'pending' };
    // A one-time payment is granted only for what it was created for. (Never refunded here: a mismatch is for a person to look at.)
    if (pi.amount !== p.amount || pi.currency !== p.currency) {
      console.error(`[settle] ${p.id}: payment is ${pi.amount} ${pi.currency}, purchase is ${p.amount} ${p.currency}`);
      void adminAlert('payment amount mismatch', `Purchase ${p.id}: PaymentIntent ${pi.id} is ${pi.amount} ${pi.currency}, the purchase ${p.amount} ${p.currency}. Not granted.`).catch(() => {});
      return { status: 'pending' };
    }
    paymentMethodId = idOf(pi.payment_method as any);
    customerId = idOf(pi.customer as any);
  } else return { status: 'pending' };
  if (!paymentMethodId && paymentIntentId) {
    paymentMethodId = idOf((await s.paymentIntents.retrieve(paymentIntentId)).payment_method as any);
  }

  // 2) Take the lease.
  const got = await q(
    `update purchases set status = 'settling', settle_at = now()
      where id = $1 and (status = 'pending' or (status = 'settling' and settle_at < now() - interval '2 minutes')) returning id`,
    [p.id],
  );
  if (!got.length) {
    const cur = await q1<{ status: string; refunded_at: string | null }>('select status, refunded_at from purchases where id = $1', [p.id]);
    if (cur?.status === 'paid') return { status: 'paid', refunded: !!cur.refunded_at };
    if (cur?.status === 'refunded_mismatch') return { status: 'mismatch', refunded: true };
    return { status: 'pending' }; // someone else is settling it right now — the client polls
  }

  try {
    return await grant({ p, items, subscription, paymentIntentId, paymentMethodId, customerId });
  } catch (e) {
    await q(`update purchases set status = 'pending' where id = $1 and status = 'settling'`, [p.id]);
    throw e;
  }
}

/** Cancels the subscription (no further charges) and refunds the payment. Both idempotent; errors propagate. */
export async function cancelAndRefund(p: { id: string; stripe_subscription_id: string | null }, paymentIntentId: string | null, rule: string) {
  const s = stripe();
  if (p.stripe_subscription_id) {
    const cur = await s.subscriptions.retrieve(p.stripe_subscription_id);
    const done = cur.status === 'canceled' || cur.status === 'incomplete_expired' ? cur : await s.subscriptions.cancel(cur.id);
    await syncSubscription(done);
  }
  if (!paymentIntentId) throw new Error(`refund ${p.id}: no payment intent found`);
  try {
    await s.refunds.create(
      { payment_intent: paymentIntentId, reason: 'requested_by_customer', metadata: { purchase_id: p.id, rule } },
      { idempotencyKey: `refund:${p.id}` },
    );
  } catch (e: any) {
    if (e?.code !== 'charge_already_refunded') throw e;
  }
}

async function grant(c: {
  p: PurchaseRow;
  items: Sku[];
  subscription: Stripe.Subscription | null;
  paymentIntentId: string | null;
  paymentMethodId: string | null;
  customerId: string | null;
}): Promise<SettleResult> {
  const { p, items, subscription, paymentIntentId, paymentMethodId, customerId } = c;
  const s = stripe();

  if (subscription) await upsertSubscription(subscription, p.user_id, p.scan_id, (items.find((i) => i !== 'deep_read') ?? 'basic_year') as Sku);
  // Saved card = default for one-click upsells.
  if (customerId && paymentMethodId) {
    await s.customers.update(customerId, { invoice_settings: { default_payment_method: paymentMethodId } }).catch(() => {});
  }

  let payerName: string | null = null;

  if (p.kind === 'checkout') {
    const pm = paymentMethodId ? await s.paymentMethods.retrieve(paymentMethodId).catch(() => null) : null;
    payerName = pm?.billing_details?.name?.trim() || null;
    const payerEmail = pm?.billing_details?.email?.trim().toLowerCase() || null;
    const scan = p.scan_id ? await q1<ScanRow>('select * from scans where id = $1', [p.scan_id]) : null;

    // The account goes by the person the report is about, so later scans of the same name stay covered when a partner's or a
    // company card paid. An email scan has no such name: there it is the payer's.
    const nameOnFile = scan && !isEmail(scan.name) ? scan.name : (payerName ?? (scan ? personName(scan.name) : null));
    const userRow = await q1<{ email: string | null }>(
      'update users set name = coalesce($2, name), email = coalesce(email, $3) where id = $1 returning email',
      [p.user_id, nameOnFile, payerEmail ?? scan?.contact_email ?? null],
    );
    const email = userRow?.email ?? null;
    // Customers are created before we know who they are: give Stripe the email + the name on the card.
    const billingName = payerName ?? nameOnFile;
    if (customerId && (email || billingName)) {
      await s.customers.update(customerId, { ...(email ? { email } : {}), ...(billingName ? { name: billingName } : {}) }).catch(() => {});
    }
    if (p.scan_id) await q(`delete from emails where scan_id = $1 and sent_at is null`, [p.scan_id]);

    if (scan) {
      // What they paid for: the Deep Archive & Image Scan. A paid subscription always stays paid: nothing here cancels or
      // refunds it, whatever the scan finds (cancelling is by request only, handled by hand — see /cancel).
      await deepScan(scan);
      // Data minimisation: the person is known now — drop what we found about the other people with this name.
      if (scan.chosen_candidate_id && scan.chosen_candidate_id !== 'none') {
        await q(`delete from findings where scan_id = $1 and candidate_id is not null and candidate_id <> $2`, [scan.id, scan.chosen_candidate_id]);
        await q(`delete from candidates where scan_id = $1 and id <> $2`, [scan.id, scan.chosen_candidate_id]);
      }
    }
  }

  // Removal service: queue one request per data-broker listing.
  if (p.scan_id && items.includes('removal')) {
    await q(
      `insert into removal_requests (id, user_id, finding_id, broker)
       select 'rr_' || f.id, $1, f.id, f.source_name from findings f join scans s on s.id = f.scan_id
        where f.scan_id = $2 and f.category = 'broker' and f.confidence is distinct from 'possible' and f.signal is distinct from 'coverage' and (f.candidate_id is null or f.candidate_id = s.chosen_candidate_id)
       on conflict do nothing`,
      [p.user_id, p.scan_id],
    );
    // They are filed by hand, so someone has to know. A mail that fails must not hold back a paid purchase.
    void adminAlert('removal bought', `Purchase ${p.id}: file the queued rows in removal_requests.`).catch(() => {});
  }

  // Final status last.
  await q(
    `update purchases set status = 'paid', payer_name = coalesce($3, payer_name), refunded_at = null,
            stripe_payment_intent_id = coalesce(stripe_payment_intent_id, $2) where id = $1`,
    [p.id, paymentIntentId, payerName],
  );

  return { status: 'paid', refunded: false };
}

export type AddOn = 'deep_read' | 'removal';
const ADD_ON_PRICE: Record<AddOn, number> = { deep_read: PRICES.deep_read, removal: REMOVAL_ONCE };

/** The add-ons sold after the purchase: the AI deep read and the data-broker removal. One payment on the saved card; they never touch the subscription. */
export async function createAddOn(opts: { scan: ScanRow; user: User; kind: AddOn }) {
  const { scan, user, kind } = opts;
  const amount = ADD_ON_PRICE[kind];
  if (!user.stripe_customer_id) throw new Error('No saved payment method');
  const s = stripe();
  const cust = (await s.customers.retrieve(user.stripe_customer_id)) as Stripe.Customer;
  const pm = idOf(cust.invoice_settings?.default_payment_method as any);
  if (!pm) throw new Error('No saved payment method');
  // The same offer already bought, or started seconds ago (double tap) → return that instead of charging again.
  const recent = await q1<{ id: string; status: string }>(
    `select id, status from purchases where user_id = $1 and scan_id = $2 and kind = 'upsell' and items @> $3::jsonb
       and (status = 'paid' or (status in ('pending','settling') and created_at > now() - interval '2 minutes')) order by created_at desc limit 1`,
    [user.id, scan.id, JSON.stringify([kind])],
  );
  if (recent) return { purchaseId: recent.id, status: recent.status === 'paid' ? ('paid' as const) : ('pending' as const) };
  const purchaseId = id('pur');
  // One Stripe object per attempt (a retry after a decline must not get the cached decline back).
  const idem = (suffix: string) => ({ idempotencyKey: `upsell:${purchaseId}:${suffix}` });

  const pi = await s.paymentIntents.create({
    amount,
    currency: CURRENCY,
    customer: user.stripe_customer_id,
    payment_method: pm,
    confirm: true, // on-session: the customer is right here tapping the button (3-D Secure handled in the browser)
    // Not limited to cards: it charges the saved method without a payment form, and an earlier buyer's may be a Link one.
    automatic_payment_methods: { enabled: true, allow_redirects: 'never' },
    description: SKU_META[kind].name,
    statement_descriptor_suffix: statementDescriptor().slice(0, 22),
    metadata: { purchase_id: purchaseId, scan_id: scan.id, user_id: user.id, items: kind },
  }, idem('pi')).catch((e: any) => e?.raw?.payment_intent as Stripe.PaymentIntent | undefined);
  if (!pi) throw new Error('Payment failed');
  await q(
    `insert into purchases (id, user_id, scan_id, kind, items, amount, currency, stripe_payment_intent_id, status)
     values ($1,$2,$3,'upsell',$4::jsonb,$5,$6,$7,'pending')`,
    [purchaseId, user.id, scan.id, JSON.stringify([kind]), amount, CURRENCY, pi.id],
  );
  if (pi.status === 'succeeded') {
    await settlePurchase(purchaseId);
    return { purchaseId, status: 'paid' as const };
  }
  return { purchaseId, status: 'requires_action' as const, clientSecret: pi.client_secret };
}

/**
 * Settles the purchase behind a PaymentIntent, for a webhook event whose metadata has no purchase_id. Null when the payment is
 * not one of ours (the Stripe account is shared with another business).
 */
export async function settleByPaymentIntent(paymentIntentId: string): Promise<SettleResult | null> {
  const p = await q1<{ id: string }>('select id from purchases where stripe_payment_intent_id = $1', [paymentIntentId]);
  return p ? settlePurchase(p.id) : null;
}

/** What the buyer's saved card shows, for "Pay with Visa •••• 4242". Never the card itself. */
export type SavedCard = { brand: string; last4: string; paymentMethodId: string };

/** The card saved with their subscription (the customer's default), or another card on the customer. Null when there is none. Never throws. */
export async function savedCard(customerId: string | null): Promise<SavedCard | null> {
  if (!customerId) return null;
  try {
    const s = stripe();
    const cust = await s.customers.retrieve(customerId, { expand: ['invoice_settings.default_payment_method'] });
    if ((cust as Stripe.DeletedCustomer).deleted) return null;
    let pm = (cust as Stripe.Customer).invoice_settings?.default_payment_method as Stripe.PaymentMethod | string | null;
    if (typeof pm === 'string') pm = await s.paymentMethods.retrieve(pm);
    if (!pm?.card) pm = (await s.paymentMethods.list({ customer: customerId, type: 'card', limit: 1 })).data[0] ?? null;
    if (!pm?.card) return null;
    return { brand: pm.card.brand, last4: pm.card.last4, paymentMethodId: pm.id };
  } catch (e) {
    console.warn('[removal-pack] saved card lookup failed', String(e));
    return null;
  }
}

let removalPackPriceOk = false;
/** The live one-time price must be exactly what the page shows; otherwise nobody is charged. */
async function checkRemovalPackPrice() {
  if (removalPackPriceOk) return;
  const p = await stripe().prices.retrieve(REMOVAL_PACK.priceId);
  if (!p.active || p.type !== 'one_time' || p.unit_amount !== REMOVAL_PACK.amount || p.currency !== REMOVAL_PACK.currency) {
    throw new Error(`Stripe price ${REMOVAL_PACK.priceId} is not the active one-time ${REMOVAL_PACK.amount} ${REMOVAL_PACK.currency} price`);
  }
  removalPackPriceOk = true;
}

/** Does this account already own the pack for this scan (paid, not refunded)? */
export async function ownsRemovalPack(userId: string, scanId: string): Promise<boolean> {
  return !!(await q1(
    `select 1 from purchases where user_id = $1 and scan_id = $2 and kind = 'upsell' and status = 'paid' and refunded_at is null and items @> '["removal_pack"]'::jsonb limit 1`,
    [userId, scanId],
  ));
}

export type RemovalPackPayment =
  | { alreadyOwned: true }
  | { alreadyOwned: false; purchaseId: string; clientSecret: string; amount: number; currency: string; savedCard: SavedCard | null };

const OPEN_PI = new Set<Stripe.PaymentIntent.Status>(['requires_payment_method', 'requires_confirmation', 'requires_action', 'processing']);

/**
 * The DIY Removal Pack: one PaymentIntent for REMOVAL_PACK.amount, unconfirmed. Nothing is charged here: the browser confirms it
 * after an explicit tap (saved card, or the Payment Element). Idempotent: already owned → alreadyOwned; an open attempt from the
 * last hour is handed back instead of making a second one.
 */
export async function createRemovalPackPayment(opts: { scan: ScanRow; user: User }): Promise<RemovalPackPayment> {
  const { scan, user } = opts;
  if (await ownsRemovalPack(user.id, scan.id)) return { alreadyOwned: true };
  if (CURRENCY !== REMOVAL_PACK.currency) throw new Error(NOT_CONFIRMED);
  const s = stripe();

  const open = await q1<{ id: string; stripe_payment_intent_id: string | null }>(
    `select id, stripe_payment_intent_id from purchases where user_id = $1 and scan_id = $2 and kind = 'upsell' and items @> '["removal_pack"]'::jsonb
       and status in ('pending','settling') and stripe_payment_intent_id is not null and created_at > now() - interval '1 hour' order by created_at desc limit 1`,
    [user.id, scan.id],
  );
  if (open?.stripe_payment_intent_id) {
    const pi = await s.paymentIntents.retrieve(open.stripe_payment_intent_id).catch(() => null);
    if (pi?.status === 'succeeded') {
      const r = await settlePurchase(open.id);
      if (r.status === 'paid') return { alreadyOwned: true };
    } else if (pi && OPEN_PI.has(pi.status) && pi.amount === REMOVAL_PACK.amount && pi.client_secret) {
      return { alreadyOwned: false, purchaseId: open.id, clientSecret: pi.client_secret, amount: pi.amount, currency: pi.currency, savedCard: await savedCard(user.stripe_customer_id) };
    }
  }

  await checkRemovalPackPrice().catch((e) => {
    console.error('[removal-pack]', String(e));
    throw new Error(NOT_CONFIRMED);
  });
  const customer = await ensureCustomer(user);
  const purchaseId = id('pur');
  await q(
    `insert into purchases (id, user_id, scan_id, kind, items, amount, currency, status) values ($1,$2,$3,'upsell',$4::jsonb,$5,$6,'pending')`,
    [purchaseId, user.id, scan.id, JSON.stringify([REMOVAL_PACK.sku]), REMOVAL_PACK.amount, REMOVAL_PACK.currency],
  );
  const pi = await s.paymentIntents.create(
    {
      amount: REMOVAL_PACK.amount,
      currency: REMOVAL_PACK.currency,
      customer,
      automatic_payment_methods: { enabled: true },
      description: 'Mirror Removal Pack (one-time)',
      statement_descriptor_suffix: statementDescriptor().slice(0, 22),
      metadata: { purchase_id: purchaseId, items: REMOVAL_PACK.sku, scan_id: scan.id, user_id: user.id, price_id: REMOVAL_PACK.priceId },
    },
    { idempotencyKey: `removal_pack:${purchaseId}` },
  ).catch(async (e) => {
    await q(`update purchases set status = 'abandoned' where id = $1 and status = 'pending'`, [purchaseId]);
    throw e;
  });
  await q('update purchases set stripe_payment_intent_id = $2 where id = $1', [purchaseId, pi.id]);
  if (!pi.client_secret) throw new Error('Payment has no client secret');
  return { alreadyOwned: false, purchaseId, clientSecret: pi.client_secret, amount: pi.amount, currency: pi.currency, savedCard: await savedCard(customer) };
}

/**
 * Mirrors a subscription from Stripe. Always re-reads it (webhook payloads can be stale, out of order or on an
 * older API version) and takes the plan from the price, so portal changes and cancel dates are right too.
 */
export async function syncSubscription(subOrId: Stripe.Subscription | string) {
  const id = typeof subOrId === 'string' ? subOrId : subOrId.id;
  const row = await q1<{ user_id: string }>('select user_id from subscriptions where stripe_subscription_id = $1', [id]);
  if (!row) return;
  const sub = await stripe().subscriptions.retrieve(id);
  const item = sub.items.data[0];
  const sku = /^selfscan_(plus_year|plus|basic_year|basic|removal)_/.exec(item?.price?.lookup_key ?? '')?.[1] ?? null;
  await q(
    `update subscriptions set status = $2, current_period_end = to_timestamp($3), cancel_at_period_end = $4,
            cancel_at = to_timestamp($5), sku = coalesce($6, sku) where stripe_subscription_id = $1`,
    [sub.id, sub.status, item?.current_period_end ?? null, sub.cancel_at_period_end, sub.cancel_at ?? null, sku],
  );
}

/** The subscription a payment belongs to (first payment or renewal), via its invoice. */
export async function subscriptionForPayment(paymentIntentId: string): Promise<{ subscriptionId: string | null; billingReason: string | null }> {
  const s = stripe();
  const list = await s.invoicePayments.list({ payment: { type: 'payment_intent', payment_intent: paymentIntentId }, limit: 1 });
  const invRef = list.data[0]?.invoice;
  const invId = typeof invRef === 'string' ? invRef : invRef?.id;
  if (!invId) return { subscriptionId: null, billingReason: null };
  const inv = await s.invoices.retrieve(invId);
  const subRef = inv.parent?.subscription_details?.subscription;
  return { subscriptionId: typeof subRef === 'string' ? subRef : (subRef?.id ?? null), billingReason: inv.billing_reason ?? null };
}

/** Stops a subscription now (no more charges). No-op if it already ended. */
export async function cancelNow(subscriptionId: string) {
  const s = stripe();
  const cur = await s.subscriptions.retrieve(subscriptionId);
  if (cur.status !== 'canceled' && cur.status !== 'incomplete_expired') await s.subscriptions.cancel(cur.id);
  await syncSubscription(cur.id);
}
