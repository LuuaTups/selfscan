import Link from 'next/link';
import { Footer } from '@/components/Footer';
import { BRAND, COMPANY, FIRST50, PRICES, REMOVAL_ONCE, REMOVAL_PACK, SUPPORT_EMAIL, YEARLY_PRICE, money } from '@/lib/config';

export const metadata = { title: 'Terms' };

// Starting point only — have this reviewed.
export default function Terms() {
  return (
    <>
    <article className="mx-auto max-w-[680px] space-y-4 pt-8 text-[16px] leading-[1.7] text-mute md:pt-14">
      <Link href="/" className="inline-block py-2 text-sm hover:text-ink">← Home</Link>
      <h1 className="display pb-2 text-[46px] sm:text-[64px]">Terms</h1>
      <p>
        {BRAND} is run by {COMPANY.name}
        {COMPANY.regCode ? ` (registry code ${COMPANY.regCode})` : ''}, {COMPANY.address}. Contact: {SUPPORT_EMAIL}.
      </p>
      <h2 className="pt-5 font-display text-[28px] leading-tight text-ink">Your own email only</h2>
      <p>
        You may only use {BRAND} to search for yourself. By starting a scan you confirm the email address (or name) is your own. Using {BRAND} to look up, monitor, screen or locate another person is not allowed.
      </p>
      <p>Results come from public sources and automated matching; they can be incomplete or wrong. We never show addresses, phone numbers or email addresses.</p>
      <h2 className="pt-5 font-display text-[28px] leading-tight text-ink">Prices and subscriptions</h2>
      <p>
        Prices are in US dollars. The full report is one plan: {YEARLY_PRICE} (basically free). It is a yearly subscription. You pay for the first year
        today, and it renews automatically every year at the same {YEARLY_PRICE} until you cancel. To cancel, press &ldquo;Cancel subscription&rdquo; on the
        account page (or go to <Link href="/cancel" className="link">/cancel</Link>), enter the email you subscribed with, and we cancel it within 2 business days; there are no
        further charges after that. We don&apos;t email receipts or renewal reminders: the renewal date is shown before you pay and on the account page.
        The name on the card or wallet does not have to be yours.
      </p>
      <p>Where the first-year offer is shown and you choose it, the first year costs {money(FIRST50.amount)}. It then renews at the regular {YEARLY_PRICE} until you cancel.</p>
      <p>The AI deep read, where it is offered at checkout or inside your report, is an optional one-time {money(PRICES.deep_read)}. It does not renew and does not change your plan.</p>
      <p>
        The Removal Pack, where it is offered inside your unlocked report, is an optional one-time {money(REMOVAL_PACK.amount, REMOVAL_PACK.currency)} payment. It is not a
        subscription and nothing renews. It is a do-it-yourself pack built from that report&apos;s findings: a removal checklist with each site&apos;s official opt-out
        or removal page, the steps and typical processing times, prefilled request letters (GDPR, CCPA/CPRA, data broker, Google and Wayback Machine) and a PDF of
        it all. {BRAND} does not submit any removal request for you; you send each one yourself, and the sites decide whether and how fast they act. It does not
        change your plan. One-time purchases are non-refundable, except where the law requires a refund.
      </p>
      <p>
        If you bought the earlier one-time data-broker removal ({money(REMOVAL_ONCE)}), we send the opt-out requests for the listings in that report as described when
        you bought it.
      </p>
      <p>If you subscribed earlier to a different plan, its price and billing period stay as they were shown to you at checkout.</p>
      <h2 className="pt-5 font-display text-[28px] leading-tight text-ink">Cancellation and refunds</h2>
      <p>
        You can cancel by request at any time: press &ldquo;Cancel subscription&rdquo; on the account page or go to <Link href="/cancel" className="link">/cancel</Link>, and enter the
        email you subscribed with. We process the request within 2 business days, and it stops all future renewals. Payments for the current paid period
        are non-refundable, except where the law requires a refund.
      </p>
      <p>One-time purchases (the AI deep read and the Removal Pack) are non-refundable, except where the law requires a refund.</p>
      <p>{BRAND} is not a consumer reporting agency and must not be used for employment, tenant screening, credit or insurance decisions.</p>
      <p>Questions or problems: {SUPPORT_EMAIL}</p>
    </article>
    <Footer />
    </>
  );
}
