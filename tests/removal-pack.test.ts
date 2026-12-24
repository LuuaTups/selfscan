// npm test  (node --test with tests/setup/register.mjs: plain Node, no extra dependencies)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Finding } from '@/lib/search/types';
import { ARCHIVE_EMAIL, ARCHIVE_HELP, GOOGLE_OUTDATED, GOOGLE_RESULTS_ABOUT_YOU, buildRemovalPack, generateRemovalPackPdf, itemKey } from '@/lib/removal-pack';

const EMAIL = 'alex.mercer@example.com';
const f = (o: Partial<Finding> & Pick<Finding, 'id' | 'category' | 'sourceDomain'>): Finding => ({ candidateId: null, sourceName: o.sourceDomain, title: o.id, surprise: 0.5, ...o });

const FINDINGS: Finding[] = [
  f({ id: 'f1', category: 'broker', sourceDomain: 'spokeo.com', sourceName: 'Spokeo', url: 'https://www.spokeo.com/Alex-Mercer/p123456' }),
  f({ id: 'f2', category: 'broker', sourceDomain: 'whitepages.com', sourceName: 'Whitepages', url: 'https://www.whitepages.com/name/Alex-Mercer/abc' }),
  f({ id: 'f3', category: 'old_account', sourceDomain: 'myspace.com', sourceName: 'Myspace', url: 'https://myspace.com/alexmercer' }),
  f({ id: 'f4', category: 'mention', sourceDomain: 'web.archive.org', sourceName: 'Wayback Machine', url: 'https://web.archive.org/web/2015/http://alexmercer.net/about' }),
  f({ id: 'f5', category: 'photo', sourceDomain: 'flickr.com', sourceName: 'Flickr', url: 'https://www.flickr.com/photos/alexm/1' }),
  f({ id: 'f6', category: 'mention', sourceDomain: 'blog.example.net', sourceName: 'A blog', url: 'https://blog.example.net/team' }),
  // Not removable: a breach, and a directory nothing was matched on.
  f({ id: 'b1', category: 'mention', sourceDomain: 'haveibeenpwned.com', signal: 'breach', url: 'https://example.com/breach' }),
  f({ id: 'c1', category: 'broker', sourceDomain: 'radaris.com', signal: 'coverage', url: 'https://radaris.com/' }),
];
const IMAGE = 'https://images.example.org/u/alex-profile.jpg';

const build = (progress: Record<string, boolean> = {}) =>
  buildRemovalPack({ scanId: 's_test123', target: EMAIL, name: 'Alex Mercer', email: EMAIL, scanDate: '2026-12-01T10:00:00Z', findings: FINDINGS, images: [IMAGE], progress });

test('buildRemovalPack: a checklist item per real finding, with verified URLs, steps and processing times', () => {
  const pack = build();
  // 6 real findings + 1 photo; the breach and the unmatched directory are left out.
  assert.equal(pack.items.length, 7);
  assert.ok(!pack.items.some((i) => i.findingUrl === 'https://example.com/breach' || i.findingUrl === 'https://radaris.com/'));
  for (const i of pack.items) {
    assert.match(i.key, /^[0-9a-f]{20}$/);
    assert.match(i.removalUrl, /^https:\/\//);
    assert.ok(i.steps.length >= 2, `${i.title} has steps`);
    assert.ok(i.processingTime.length > 5, `${i.title} has a processing time`);
  }
  const by = (url: string) => pack.items.find((i) => i.findingUrl === url)!;
  const spokeo = by('https://www.spokeo.com/Alex-Mercer/p123456');
  assert.equal(spokeo.category, 'data_broker');
  assert.equal(spokeo.removalUrl, 'https://www.spokeo.com/optout');
  assert.match(spokeo.processingTime, /24-48 hours/);
  assert.equal(by('https://www.whitepages.com/name/Alex-Mercer/abc').removalEmail, 'privacyrequest@whitepages.com');
  assert.equal(by('https://myspace.com/alexmercer').category, 'account');
  const archive = by('https://web.archive.org/web/2015/http://alexmercer.net/about');
  assert.equal(archive.category, 'archive');
  assert.equal(archive.removalUrl, ARCHIVE_HELP);
  assert.equal(archive.removalEmail, ARCHIVE_EMAIL);
  const photo = by(IMAGE);
  assert.equal(photo.category, 'photo');
  assert.equal(photo.removalUrl, GOOGLE_RESULTS_ABOUT_YOU);
  assert.ok(photo.links.some((l) => l.url === GOOGLE_OUTDATED));
  assert.equal(pack.counts.data_broker, 2);
  // Brokers come first.
  assert.equal(pack.items[0].category, 'data_broker');
  // Stable keys, and ticks come back from the saved progress.
  assert.equal(spokeo.key, itemKey('data_broker', 'https://www.spokeo.com/Alex-Mercer/p123456'));
  const again = build({ [spokeo.key]: true });
  assert.equal(again.items.find((i) => i.key === spokeo.key)!.done, true);
  assert.equal(again.done, 1);
  assert.equal(new Date(pack.recheckDate).toISOString(), '2026-12-31T10:00:00.000Z');
});

test('buildRemovalPack: five letters, prefilled with the email and the finding URLs', () => {
  const pack = build();
  assert.deepEqual(pack.letters.map((l) => l.id), ['gdpr', 'ccpa', 'broker', 'google', 'wayback']);
  for (const l of pack.letters) {
    assert.ok(l.body.includes(EMAIL), `${l.id} has the email`);
    assert.ok(l.body.includes('Alex Mercer'), `${l.id} has the name`);
    assert.ok(l.urls.length > 0, `${l.id} names URLs`);
    for (const u of l.urls) assert.ok(l.body.includes(u), `${l.id} lists ${u}`);
  }
  const L = Object.fromEntries(pack.letters.map((l) => [l.id, l]));
  assert.match(L.gdpr.body, /Article 17/);
  assert.ok(L.gdpr.body.includes('https://www.spokeo.com/Alex-Mercer/p123456'));
  assert.match(L.ccpa.body, /1798\.105/);
  assert.ok(L.broker.body.includes('https://www.whitepages.com/name/Alex-Mercer/abc'));
  assert.ok(L.google.body.includes(GOOGLE_RESULTS_ABOUT_YOU) && L.google.body.includes(GOOGLE_OUTDATED));
  assert.equal(L.google.mailto, null);
  assert.equal(L.wayback.to, ARCHIVE_EMAIL);
  assert.ok(L.wayback.body.includes('https://web.archive.org/web/2015/http://alexmercer.net/about'));
  assert.ok(L.wayback.mailto!.startsWith(`mailto:${ARCHIVE_EMAIL}?subject=`));
  assert.ok(decodeURIComponent(L.gdpr.mailto!.split('body=')[1]).includes(EMAIL));
});

test('buildRemovalPack: no findings, no items (nothing is made up)', () => {
  const pack = buildRemovalPack({ scanId: 's_empty', target: EMAIL, email: EMAIL, scanDate: new Date(), findings: [FINDINGS[6], FINDINGS[7]] });
  assert.equal(pack.items.length, 0);
  assert.equal(pack.letters.length, 5);
});

test('generateRemovalPackPdf: a valid PDF 1.4 with the checklist and the letters', () => {
  const pack = build({ [itemKey('data_broker', 'https://www.spokeo.com/Alex-Mercer/p123456')]: true });
  const bytes = generateRemovalPackPdf(pack, 'Mirror');
  const pdf = Buffer.from(bytes).toString('latin1');
  assert.ok(pdf.startsWith('%PDF-1.4\n'));
  assert.ok(pdf.trimEnd().endsWith('%%EOF'));
  // xref: every offset points at its object.
  const startxref = Number(/startxref\n(\d+)\n%%EOF/.exec(pdf)![1]);
  assert.ok(pdf.slice(startxref).startsWith('xref\n'));
  const [, first, count] = /^xref\n(\d+) (\d+)\n/.exec(pdf.slice(startxref))!;
  assert.equal(Number(first), 0);
  const entries = pdf.slice(startxref).split('\n').slice(2, 2 + Number(count));
  entries.slice(1).forEach((e, i) => {
    const off = Number(e.slice(0, 10));
    assert.ok(pdf.slice(off).startsWith(`${i + 1} 0 obj`), `object ${i + 1} at ${off}`);
  });
  assert.match(pdf, new RegExp(`/Size ${count} /Root 1 0 R`));
  // Stream lengths are right.
  for (const m of pdf.matchAll(/<< \/Length (\d+) >>\nstream\n/g)) {
    const start = m.index! + m[0].length;
    assert.equal(pdf.slice(start + Number(m[1]), start + Number(m[1]) + 10), '\nendstream');
  }
  const pages = Number(/\/Type \/Pages \/Kids \[[^\]]*\] \/Count (\d+)/.exec(pdf)![1]);
  assert.ok(pages >= 6, `multi-page (${pages})`); // checklist + one page per letter
  // The text: checklist, status, URLs, letters.
  for (const t of ['Mirror Removal Pack', 'Your removal checklist', 'Opt out of Spokeo', 'https://www.spokeo.com/optout', 'DONE', 'PENDING', 'Expected processing time', 'GDPR Article 17 erasure request', 'CCPA/CPRA delete request', 'Wayback Machine exclusion request', EMAIL]) {
    assert.ok(pdf.includes(t), `PDF contains "${t}"`);
  }
  // A long URL is wrapped, never runs off the page: no text line wider than the page.
  assert.ok(!/\(.{200,}\) Tj/.test(pdf));
});

// ---- Fulfilment: settlePurchase / the payment_intent.succeeded path, against a real (in-memory) Postgres and a fake Stripe ----

test('removal_pack fulfilment is idempotent, also when the confirm call and the webhook run at once', async () => {
  process.env.PGLITE_DIR = 'memory://';
  process.env.STRIPE_SECRET_KEY = 'sk_test_fake';
  delete process.env.DATABASE_URL;
  const { q, q1 } = await import('@/lib/db');
  const { settlePurchase, settleByPaymentIntent, createRemovalPackPayment } = await import('@/lib/checkout');
  const { getEntitlement } = await import('@/lib/scans');
  // The recording Stripe stub (tests/stubs/stripe.mjs) answers each call from a handler; PaymentIntents live in a Map here.
  const fake = { paymentIntents: new Map<string, any>() };
  const stub = (globalThis as any).__stripe as { handlers: Record<string, (...a: any[]) => any> };
  stub.handlers['paymentIntents.retrieve'] = async (id: string) => {
    const pi = fake.paymentIntents.get(id);
    if (!pi) throw Object.assign(new Error(`No such payment_intent: ${id}`), { code: 'resource_missing' });
    return { ...pi };
  };
  stub.handlers['customers.update'] = async (id: string) => ({ id });
  stub.handlers['paymentMethods.retrieve'] = async (id: string) => ({ id, billing_details: {} });

  await q(`insert into users (id, provider, provider_sub, email, name, stripe_customer_id) values ('u_1','email','u1',$1,'Alex Mercer','cus_1')`, [EMAIL]);
  await q(`insert into scans (id, visitor_id, user_id, name, status) values ('s_1','v_1','u_1',$1,'done')`, [EMAIL]);
  const scan = (await q1<any>(`select * from scans where id = 's_1'`))!;
  const user = { id: 'u_1', provider: 'email', email: EMAIL, name: 'Alex Mercer', stripe_customer_id: 'cus_1', referral_code: null, marketing_opt_in: false };

  const insert = (id: string, pi: string, amount = 999) =>
    q(`insert into purchases (id, user_id, scan_id, kind, items, amount, currency, stripe_payment_intent_id, status) values ($1,'u_1','s_1','upsell','["removal_pack"]',$2,'usd',$3,'pending')`, [id, amount, pi]);

  // Not paid yet → pending, nothing granted.
  fake.paymentIntents.set('pi_1', { id: 'pi_1', status: 'requires_payment_method', amount: 999, currency: 'usd', customer: 'cus_1', payment_method: null });
  await insert('pur_1', 'pi_1');
  assert.equal((await settlePurchase('pur_1')).status, 'pending');
  assert.equal((await getEntitlement(scan, user)).removalPack, false);

  // Paid: the confirm endpoint and the webhook settle it at the same moment.
  fake.paymentIntents.set('pi_1', { id: 'pi_1', status: 'succeeded', amount: 999, currency: 'usd', customer: 'cus_1', payment_method: 'pm_1' });
  const both = await Promise.all([settlePurchase('pur_1'), settlePurchase('pur_1'), settleByPaymentIntent('pi_1')]);
  assert.ok(both.some((r) => r?.status === 'paid'));
  assert.ok(both.every((r) => r?.status === 'paid' || r?.status === 'pending')); // the loser of the lease polls again
  // ...and every later call (a webhook retry) is a no-op that says paid.
  assert.deepEqual(await settlePurchase('pur_1'), { status: 'paid', refunded: false });
  assert.deepEqual(await settleByPaymentIntent('pi_1'), { status: 'paid', refunded: false });
  const rows = await q<{ status: string }>(`select status from purchases where scan_id = 's_1'`);
  assert.deepEqual(rows.map((r) => r.status), ['paid']);
  assert.equal((await getEntitlement(scan, user)).removalPack, true);

  // Buying again is refused before Stripe is touched.
  assert.deepEqual(await createRemovalPackPayment({ scan, user }), { alreadyOwned: true });

  // A payment that is not ours (no purchase row) is ignored by the webhook fallback.
  assert.equal(await settleByPaymentIntent('pi_someone_else'), null);

  // A payment for a different amount is never granted.
  fake.paymentIntents.set('pi_2', { id: 'pi_2', status: 'succeeded', amount: 100, currency: 'usd', customer: 'cus_1', payment_method: 'pm_1' });
  await insert('pur_2', 'pi_2');
  assert.equal((await settlePurchase('pur_2')).status, 'pending');
  assert.equal((await q1<{ status: string }>(`select status from purchases where id = 'pur_2'`))!.status, 'pending');

  // Refunded (webhook revoke) → no longer entitled.
  await q(`update purchases set status = 'refunded', refunded_at = now() where id = 'pur_1'`);
  assert.equal((await getEntitlement(scan, user)).removalPack, false);
});
