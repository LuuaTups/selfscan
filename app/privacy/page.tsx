import Link from 'next/link';
import { Footer } from '@/components/Footer';
import { BRAND, COMPANY, DATA_RETENTION_DAYS, SUPPORT_EMAIL } from '@/lib/config';

export const metadata = { title: 'Privacy policy' };

// Starting point only — have this reviewed for your company and the countries you sell in.
export default function Privacy() {
  const H = ({ children }: { children: React.ReactNode }) => <h2 className="pt-5 font-display text-[28px] leading-tight text-ink">{children}</h2>;
  return (
    <>
    <article className="mx-auto max-w-[680px] space-y-4 pt-8 text-[16px] leading-[1.7] text-mute md:pt-14">
      <Link href="/" className="inline-block py-2 text-sm hover:text-ink">← Home</Link>
      <h1 className="display pb-2 text-[46px] sm:text-[64px]">Privacy policy</h1>
      <p>
        {BRAND} lets you search public sources for what is tied to <b className="font-medium text-ink">your own email address</b> and see what a stranger would find. The controller is{' '}
        {COMPANY.name}
        {COMPANY.regCode ? `, registry code ${COMPANY.regCode}` : ''}, {COMPANY.address} ({SUPPORT_EMAIL}).
      </p>
      <H>What we collect and why</H>
      <p>
        The email address you type (or, in older scans, your name and city), the username and name it contains, and the public results we find
        (to provide the scan you asked for); the same email to fill in the checkout and to send your link, sign-in links, alerts
        and — only if you tick the box — reminders; payment details handled by Stripe, of which we keep the name on the payment, the email
        and the purchase record (to provide the report and meet accounting law); basic usage events (screens viewed, buttons tapped) and, if allowed,
        ad-measurement cookies (to improve the product and measure our ads). Legal bases: the contract with you, our legitimate interests in running and
        improving the service, consent for optional emails and — in the EU/UK — for ad cookies, and legal obligations for billing records.
      </p>
      <p>
        If you sign up for free leak alerts, we store the email address, the scan it came from, when you signed up and from which IP address, and the list
        of known breaches the address was in at the last check. We use them only to check that address once a week and to send the alert emails.
        Unsubscribing stops the checks and the emails at once; we keep the row marked as unsubscribed for {DATA_RETENTION_DAYS} days, then delete it.
      </p>
      <H>People with a similar name or username</H>
      <p>
        Public results often include other people who share a name or username. We show the strongest match first and let you switch to another one, never show their contact
        details, never generate AI summaries about them, delete them from a report once it is unlocked, and delete everything after{' '}
        {DATA_RETENTION_DAYS} days. If you think you appeared in someone else&apos;s scan, email {SUPPORT_EMAIL} and we&apos;ll delete it.
      </p>
      <H>Who we share data with</H>
      <p>
        Stripe (payments), Tavily and Exa (web search — the email address you scan, and the username and name in it, are sent as queries), XposedOrNot (the email address you scan, to check it against known data breaches, and once a week the address you signed up for leak alerts with), Gravatar (a one-way MD5 code of that address, to look up its public photo and profile), the Internet Archive (after you unlock a report, the username and domain are looked up in the Wayback Machine), Anthropic (AI summaries, if enabled), our email provider
        and Zone.ee (hosting, EU), and — only with ad cookies allowed — Meta and TikTok (ad measurement). Some are in the US; transfers rely on the EU-US
        Data Privacy Framework or Standard Contractual Clauses.
      </p>
      <H>How long we keep it</H>
      <p>
        Searches and their results are deleted after {DATA_RETENTION_DAYS} days, unless you have an active subscription, in which case we keep them until
        it ends. Leak-alert sign-ups are kept until you unsubscribe, then {DATA_RETENTION_DAYS} more days. Purchase and consent records are kept as long as accounting law requires (7 years in Estonia).
      </p>
      <H>Your rights</H>
      <p>
        You can delete everything at any time on the <Link href="/account" className="link">account page</Link>, or email {SUPPORT_EMAIL} for
        access, correction, export, objection or deletion. You can also complain to the Estonian Data Protection Inspectorate (aki.ee) or your local
        authority. &quot;Do not sell or share my info&quot; in the footer turns ad measurement off; we also respect Global Privacy Control.
      </p>
      <H>Not for screening</H>
      <p>{BRAND} is not a consumer reporting agency. Results must not be used for employment, tenant screening, credit or insurance decisions.</p>
    </article>
    <Footer />
    </>
  );
}
