import Link from 'next/link';
import { Footer } from '@/components/Footer';
import { BRAND, COMPANY, PRICES, REFUND_DAYS, SUPPORT_EMAIL, YEARLY_PRICE, money } from '@/lib/config';

export const metadata = { title: 'Terms' };

// Starting point only — have this reviewed.
export default function Terms() {
  return (
    <>
    <article className="mx-auto max-w-[680px] space-y-4 pt-8 text-[16px] leading-[1.7] text-mute md:pt-14">
      <Link href="/" className="inline-block py-2 text-sm hover:text-ink">← Home</Link>
      <h1 className="display pb-2 text-[34px] sm:text-[46px]">Terms</h1>
      <p>
        {BRAND} is run by {COMPANY.name}
        {COMPANY.regCode ? ` (registry code ${COMPANY.regCode})` : ''}, {COMPANY.address}. Contact: {SUPPORT_EMAIL}.
      </p>
      <h2 className="pt-5 text-[20px] font-medium tracking-tight text-ink">Your own email only</h2>
      <p>
        You may only use {BRAND} to search for yourself. By starting a scan you confirm the email address (or name) is your own. Using {BRAND} to look up, monitor, screen or locate another person is not allowed.
      </p>
      <p>Results come from public sources and automated matching; they can be incomplete or wrong. We never show addresses, phone numbers or email addresses.</p>
      <h2 className="pt-5 text-[20px] font-medium tracking-tight text-ink">Prices and subscriptions</h2>
      <p>
        Prices are in US dollars. The full report is one plan: {YEARLY_PRICE} (basically free). It is a yearly subscription. You pay for the first year
        today, and it renews automatically every year at the same {YEARLY_PRICE} until you cancel. Cancel any time in 2 clicks on the
        account page; you keep access until the end of the period you paid for, and there are no further charges. We don&apos;t email receipts or renewal
        reminders: the renewal date is shown before you pay and on the account page.
      </p>
      <p>The AI deep read, where it is offered inside your report, is an optional one-time {money(PRICES.deep_read)}. It does not renew and does not change your plan.</p>
      <p>If you subscribed earlier to a different plan, its price and billing period stay as they were shown to you at checkout.</p>
      <h2 className="pt-5 text-[20px] font-medium tracking-tight text-ink">Money-back guarantee and refunds</h2>
      <p>
        Within {REFUND_DAYS} days of your first payment you can refund yourself in full — plan and add-ons — from the account page, no questions asked.
        The deep scan runs right after you pay. If your complete report then has fewer than 5 findings (not counting results matched on a similar name or username alone, marked “possible match” in the report, or people-search sites we list for you to check without having matched a listing), your payment is refunded automatically, the plan ends and
        the report stays open. The name on the card or wallet does not have to be yours.
      </p>
      <p>{BRAND} is not a consumer reporting agency and must not be used for employment, tenant screening, credit or insurance decisions.</p>
      <p>Questions or problems: {SUPPORT_EMAIL}</p>
    </article>
    <Footer />
    </>
  );
}
