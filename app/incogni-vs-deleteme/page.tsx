import type { Metadata } from 'next';
import Link from 'next/link';
import { HeroForm } from '../HeroForm';
import { Footer } from '@/components/Footer';
import { HeroStage } from '@/components/HeroStage';
import { Faq } from '@/components/Faq';
import { TrackView } from '@/components/ui';
import { BRAND } from '@/lib/config';

// SEO comparison page for "incogni vs deleteme" searches: the email box above the fold, then a neutral comparison.
// Every price, broker count, region, refund term and feature below was checked by hand on the official pages in December 2026
// (incogni.com/pricing, joindeleteme.com/pricing/ and its refund help article and sites-we-remove-from page, optery.com/pricing).
// Do not add a figure that was not checked there; write "Not stated" instead. No ratings, reviews or testimonials.
// What it says about Mirror must match app/delete-data-brokers/page.tsx: Mirror finds listings, it never removes anything itself.
// No Mirror price on this page.
const TITLE = 'Incogni vs DeleteMe (2026): Price, Coverage and Refunds';
const DESCRIPTION =
  'Incogni vs DeleteMe, with Optery: yearly and monthly prices, data brokers covered, where each works, refunds and how removal works, side by side.';
const IMAGE = { url: '/og.png', width: 1200, height: 630, alt: TITLE };

const PRICING = {
  incogni: 'https://incogni.com/pricing',
  deleteme: 'https://joindeleteme.com/pricing/',
  optery: 'https://www.optery.com/pricing/',
};
const DELETEME_REFUNDS = 'https://help.joindeleteme.com/hc/en-us/articles/8171940305683';
const DELETEME_SITES = 'https://joindeleteme.com/sites-we-remove-from/';
const CTA = 'See what’s exposed before you pay for removal';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/incogni-vs-deleteme' },
  // A page's openGraph replaces the layout's whole object, so the shared parts are repeated here.
  openGraph: { type: 'article', url: '/incogni-vs-deleteme', title: TITLE, description: DESCRIPTION, images: [IMAGE] },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION, images: [IMAGE] },
};

const ext = { target: '_blank', rel: 'noopener noreferrer', className: 'link' } as const;

/** [row, Incogni, DeleteMe, Optery]. Only cells checked on the official pages; anything else is "Not stated". */
const ROWS: [string, string, string, string][] = [
  ['Price per year, 1 person', '$95.88 (Standard, $7.99/mo billed annually). Unlimited: $179.88', '$129.00 (1 year, 1 person, $10.75/mo billed annually)', 'Core: $39 ($3.25/mo). Extended: $149 ($12.42/mo)'],
  ['Monthly option', 'Standard: $15.98/mo', 'Not stated', 'Core $3.99/mo, Extended $14.99/mo, Ultimate $24.99/mo'],
  ['Data brokers covered', '420+ data broker sites, all plans', '969 data brokers (its “sites we remove from” page)', 'Core 385+, Extended 565+, Ultimate 645+ sites'],
  ['Where available', 'US (incl. territories), Canada, EU, Switzerland, UK, Norway, Iceland, Liechtenstein', 'US plan: U.S. residents only. The country selector also lists Canada, Australia and the UK', 'Not stated'],
  ['Details you can submit', 'Up to 3 emails, 3 addresses and 3 phone numbers', 'Unlimited aliases, previous names and email addresses', 'Core: 1 name and city/state per user'],
  ['More than one person', 'Family: $191.88/yr, up to 5 members. Family Unlimited: $275.88/yr', '2 years, 2 people: $349 every 2 years', 'Not stated'],
  ['Free tier', 'None stated on the pricing page', 'None stated', 'Free Basic: self-service opt-outs and an exposure report with screenshots, no card'],
  ['Refund / guarantee', '30-day money-back guarantee: full refund within 30 days of signing up', '100% Satisfaction Guarantee. Full refund before your first Privacy Report, pro-rated after', '30-Day Money Back Guarantee'],
  ['How removal works', 'Automated, recurring removal requests. Unlimited adds custom removal requests', 'Automated services plus custom removal requests, with a Personal DeleteMe Expert', 'Core: fully automated, no human agent'],
  ['Reporting', 'Monthly progress reports', 'Quarterly privacy reports', 'Core: monthly automated scans and removals. Free: exposure report'],
  ['Support', 'Live phone support on Unlimited', 'Email, chat and phone', 'Not stated'],
];

const FAQ: [string, string][] = [
  ['Is Incogni or DeleteMe cheaper?', 'For one person on a yearly plan, Incogni Standard is cheaper: $95.88 a year against $129.00 for DeleteMe, as listed in December 2026. Optery Core is $39 a year but covers one name and city or state per user. Check the official pricing pages before you buy.'],
  ['Which covers more data brokers?', 'By their own counts, DeleteMe says it removes information from 969 data brokers, Incogni says 420+ data broker sites on all plans, and Optery lists 385+ to 645+ sites depending on the plan. Each company counts in its own way, so the numbers are not a like-for-like measure of which sites list you.'],
  ['Can I use Incogni or DeleteMe outside the US?', 'Incogni lists the US and its territories, Canada, the EU, Switzerland, the UK, Norway, Iceland and Liechtenstein. DeleteMe’s US plan is for U.S. residents only; its site also lists Canada, Australia and the UK. Optery’s pricing page does not say.'],
  ['Can I get a refund?', 'Incogni and Optery both offer a 30-day money-back guarantee. DeleteMe refunds in full before your first Privacy Report and pro-rates the unused time after it. All three say you can cancel any time.'],
  ['Can I remove myself from data brokers for free?', 'Yes. The major people-search sites let you opt out for free on their own opt-out pages. It takes longer, you have to repeat it when listings come back, and you need to know where you are listed first. Our step-by-step guide covers Spokeo, Whitepages, BeenVerified and other major sites.'],
  [`Does ${BRAND} remove my data from data brokers?`, `No. ${BRAND} finds where you are listed; it does not remove or delete anything for you and does not contact brokers on your behalf. The full report gives you the removal steps and opt-out link for each people-search listing it finds, and for sites that take opt-outs by email it opens a ready-written request in your own mail app. You send every request yourself.`],
];

const JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
};

/** A section of the guide: the heading on the left from lg up, the text on the right, on the same columns as the hero. */
function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="hairline-t mt-16 grid gap-x-14 gap-y-6 pt-10 md:mt-24 md:pt-14 lg:grid-cols-[1fr_1.45fr]">
      <h2 className="section-title max-w-[16ch]">{title}</h2>
      <div className="min-w-0 max-w-[62ch] space-y-5 text-pretty text-[16px] leading-[1.7] text-silver md:text-[17px]">{children}</div>
    </section>
  );
}

function H3({ children }: { children: React.ReactNode }) {
  return <h3 className="font-display text-[24px] leading-tight text-ink md:text-[28px]">{children}</h3>;
}

const SERVICES = ['Incogni', 'DeleteMe', 'Optery'] as const;
const cellTone = (c: string) => (c === 'Not stated' || c.startsWith('None stated') ? 'text-mute' : 'text-silver');

/** The comparison, from the one ROWS array. Below md: one stacked card per service (no sideways scrolling). From md up: the real table. */
function Comparison() {
  return (
    <>
      <ul className="space-y-4 md:hidden" aria-label="Incogni, DeleteMe and Optery compared, as listed on their official pages in December 2026">
        {SERVICES.map((s, col) => (
          <li key={s} className="rounded-[3px] border border-line">
            <h3 className="border-b border-line-strong px-4 py-3 font-display text-[21px] font-normal leading-tight text-ink">{s}</h3>
            <dl className="text-[14px] leading-[1.55]">
              {ROWS.map(([label, ...cells]) => (
                <div key={label} className="border-b border-line px-4 py-3 last:border-b-0">
                  <dt className="text-mute">{label}</dt>
                  <dd className={`mt-0.5 ${cellTone(cells[col])}`}>{cells[col]}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
      <ComparisonTable />
    </>
  );
}

function ComparisonTable() {
  return (
    <div className="hidden min-w-0 overflow-x-auto overscroll-x-contain rounded-[3px] border border-line md:block" role="region" aria-label="Incogni, DeleteMe and Optery compared" tabIndex={0}>
      <table className="w-full min-w-[680px] border-collapse text-left text-[14px] leading-[1.55] md:text-[15px]">
        <caption className="sr-only">Incogni, DeleteMe and Optery: prices, coverage, availability, refunds and how removal works, as listed on their official pages in December 2026</caption>
        <thead>
          <tr className="border-b border-line-strong">
            <th scope="col" className="sticky left-0 w-[9.5rem] bg-surface px-3 py-3 font-normal text-mute md:w-[12rem] md:px-4"><span className="sr-only">Feature</span></th>
            {SERVICES.map((s) => (
              <th key={s} scope="col" className="px-3 py-3 font-display text-[19px] font-normal text-ink md:px-4 md:text-[21px]">{s}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map(([label, ...cells]) => (
            <tr key={label} className="border-b border-line align-top last:border-b-0">
              <th scope="row" className="sticky left-0 bg-surface px-3 py-3 font-normal text-mute md:px-4">{label}</th>
              {cells.map((c, i) => (
                <td key={i} className={`px-3 py-3 md:px-4 ${cellTone(c)}`}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Page() {
  return (
    <>
      <TrackView screen="seo_incogni_vs_deleteme" />
      <HeroStage
        title="Incogni vs DeleteMe, compared."
        sub={`${CTA}. Type your email for the free 30-second scan. No card.`}
        form={
          <div className="min-w-0">
            <HeroForm hook={null} refCode="seo-compare" />
            <p className="mt-3 max-w-[52ch] text-pretty text-[14px] leading-snug text-mute">After the scan you get a privacy score you can share. It shows only the score and counts, never your email.</p>
          </div>
        }
      />

      <article>
        <Part title="The short version">
          <p>Incogni, DeleteMe and Optery all do the same basic job: they send opt-out and removal requests to data brokers and people-search sites on your behalf, and keep at it for as long as you subscribe. The differences are in price, how many sites each covers, which countries they serve and how much a human is involved.</p>
          <p>On the numbers they publish, Incogni is the cheaper of the two headline names for one person on a yearly plan, and it lists more countries where it works. DeleteMe counts more data brokers, lets you submit unlimited aliases and email addresses, and pairs its automated removals with custom requests and a named expert. Optery is the only one of the three with a free tier, and its cheapest paid plan is the lowest-priced, with tighter limits.</p>
          <p>None of them is the right answer for everyone. Which one makes sense depends mostly on where you live and how many sites actually list you, which is worth finding out before you pay anyone.</p>
        </Part>

        <section className="hairline-t mt-16 grid grid-cols-1 gap-x-14 gap-y-6 pt-10 md:mt-24 md:pt-14 lg:grid-cols-[1fr_1.45fr]">
          <h2 className="section-title max-w-[16ch]">Side by side</h2>
          <div className="min-w-0 max-w-[62ch] space-y-3 text-pretty text-[15px] leading-[1.6] text-silver">
            <p>
              <b className="font-semibold text-ink">Prices and plan details checked December 2026 on the official pricing pages.</b> They change, and sales come and go, so check before you buy:{' '}
              <a href={PRICING.incogni} {...ext}>incogni.com/pricing</a>, <a href={PRICING.deleteme} {...ext}>joindeleteme.com/pricing</a> and <a href={PRICING.optery} {...ext}>optery.com/pricing</a>.
            </p>
            <p className="text-mute">Prices in USD as listed on the pricing pages. “Not stated” means we could not find it on the official pages.</p>
          </div>
          <div className="min-w-0 lg:col-span-2">
            <Comparison />
          </div>
          <div className="min-w-0 lg:col-start-2">
            <a href="#email" className="btn-primary py-3 text-center text-balance sm:max-w-[460px]">{CTA}</a>
          </div>
        </section>

        <Part title="How each service works">
          <div className="space-y-6">
            <div>
              <H3>Incogni</H3>
              <p className="mt-1.5">Incogni sends automated removal requests to the 420+ data broker sites it covers, on every plan, and repeats them, since brokers tend to relist people. You can submit up to 3 email addresses, 3 home addresses and 3 phone numbers, and you get a monthly progress report. The Unlimited plan adds custom data removal with unlimited custom removal requests, an exposure scanner, a privacy score and live phone support. Incogni says some data brokers comply within hours and others take weeks.</p>
            </div>
            <div>
              <H3>DeleteMe</H3>
              <p className="mt-1.5">DeleteMe combines automated services with custom removal requests, and every plan includes a Personal DeleteMe Expert along with email, chat and phone support. You can add unlimited aliases, previous names and email addresses, which matters if you have changed your name or used several spellings. It sends a privacy report every quarter, and says new opt-outs are added through the year at no extra cost.</p>
            </div>
            <div>
              <H3>Optery</H3>
              <p className="mt-1.5">Optery starts with a free Basic plan: a personalized exposure report with screenshots, and self-service tools to opt out yourself. Its paid plans automate the removals. Core is fully automated with no human agent, runs scans and removals monthly, and covers one name and one city or state per user. Extended and Ultimate cover more sites.</p>
            </div>
          </div>
        </Part>

        <Part title="Price comparison">
          <p>For one person, paid yearly, the listed prices in December 2026 were:</p>
          <ul className="list-disc space-y-2 pl-5 marker:text-mute">
            <li><b className="font-semibold text-ink">Incogni Standard:</b> $95.88 a year ($7.99 a month, billed annually), or $15.98 a month billed monthly. Unlimited is $179.88 a year.</li>
            <li><b className="font-semibold text-ink">DeleteMe:</b> $129.00 a year for 1 person ($10.75 a month, billed annually). It renews automatically unless you cancel.</li>
            <li><b className="font-semibold text-ink">Optery:</b> Core is $39 a year or $3.99 a month; Extended is $149 a year or $14.99 a month; Ultimate is $24.99 a month.</li>
          </ul>
          <p>For households, Incogni&apos;s Family plan is $191.88 a year for up to 5 members, and Family Unlimited is $275.88. DeleteMe lists a 2-person plan at $349 every 2 years. Kanary, another removal service, lists Core at $250 a year and Advanced at $500 a year.</p>
          <p>The cheapest plan is not always the cheapest per site that actually lists you. If you appear on a handful of people-search sites, a low-cost or free option may cover them. If you have a long history of addresses and names, the limits on what you can submit start to matter more than the sticker price.</p>
        </Part>

        <Part title="Coverage: brokers and countries">
          <p>
            Each company publishes its own count. DeleteMe says it removes private information from <a href={DELETEME_SITES} {...ext}>969 data brokers</a>. Incogni covers 420+ data broker sites on all plans. Optery lists 385+ sites on Core, 565+ on Extended and 645+ on Ultimate. These counts are not measured the same way, and a bigger list only helps if the extra sites are ones that list you.
          </p>
          <p>Where you live narrows the choice quickly. Incogni lists residents of the US and its territories, Canada, the EU, Switzerland, the UK, Norway, Iceland and Liechtenstein. DeleteMe&apos;s US plan is for U.S. residents only; its site&apos;s country selector also offers Canada, Australia and the United Kingdom. Optery&apos;s pricing page does not say where it is available.</p>
          <p>Most people-search sites are US-based. If you live elsewhere, you may find few or no listings at all, which is useful to know before you sign up for anything.</p>
        </Part>

        <Part title="Refunds and cancelling">
          <p>All three offer some form of money-back promise. Incogni has a 30-day money-back guarantee on all plans: cancel within 30 days of signing up and it refunds the full amount. Optery has a 30-day money back guarantee and says you can cancel any time.</p>
          <p>
            DeleteMe calls it a 100% Satisfaction Guarantee. Its <a href={DELETEME_REFUNDS} {...ext}>refund policy</a> says you can cancel or turn off auto-renewal at any time, you get a full refund if you have not yet received your first Privacy Report, and after that a pro-rated refund for the unused time.
          </p>
          <p>Whichever you choose, note the renewal date. Yearly plans renew automatically unless you cancel.</p>
        </Part>

        <Part title="Doing it yourself for free">
          <p>Every major people-search site has a free opt-out page. What a paid service sells is the time it saves and the repetition: it keeps sending requests when listings come back, which they often do.</p>
          <p>Doing it by hand means finding each listing, submitting it on the site&apos;s opt-out page, clicking the confirmation email, and checking again every few months. For a few sites, that is an evening. For dozens, it is a project.</p>
          <p>
            Here is a step-by-step guide to <Link href="/delete-data-brokers" className="link">removing yourself from data brokers</Link>, with the opt-out page for each major site, and a walkthrough for <Link href="/remove-from-spokeo" className="link">removing yourself from Spokeo</Link>. Search engines are a separate step: see how to <Link href="/remove-personal-info-from-google" className="link">remove your personal info from Google</Link>.
          </p>
        </Part>

        <section className="hairline-t mt-16 grid gap-x-14 gap-y-6 pt-10 md:mt-24 md:pt-14 lg:grid-cols-[1fr_1.45fr]">
          <h2 className="section-title max-w-[16ch]">Check what’s exposed before you pay</h2>
          <div className="min-w-0 max-w-[62ch] space-y-5 text-pretty text-[16px] leading-[1.7] text-silver md:text-[17px]">
            <p>Before you pick a plan, it helps to know what is publicly out there about you. {BRAND} is a scan, not a removal service: it shows you what it finds first. It does not remove anything for you and does not contact data brokers on your behalf.</p>
            <p>The free 30-second scan needs only your email and no card. It looks for accounts tied to your address, checks a breach index, and searches well-known people-search sites for listings under the name your address spells out. The full report goes deeper and gives you the removal links and steps for each people-search listing it finds, so you can opt out yourself or decide whether a paid service is worth it.</p>
            <p>
              For a wider look at what can be found about you, see <Link href="/check-digital-footprint" className="link">how to check your digital footprint</Link>.
            </p>
            <a href="#email" className="btn-primary mt-2 py-3 text-center text-balance sm:max-w-[460px]">{CTA}</a>
          </div>
        </section>
      </article>

      <section className="hairline-t mt-16 grid gap-x-14 gap-y-6 pt-10 md:mt-24 md:pt-14 lg:grid-cols-[1fr_1.45fr]">
        <h2 className="section-title">Questions, answered plainly</h2>
        <Faq items={FAQ} />
      </section>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD).replace(/</g, '\\u003c') }} />
      <Footer billing={false} />
    </>
  );
}
