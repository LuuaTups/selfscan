import type { Metadata } from 'next';
import Link from 'next/link';
import { HeroForm } from '../HeroForm';
import { Footer } from '@/components/Footer';
import { HeroStage } from '@/components/HeroStage';
import { Faq } from '@/components/Faq';
import { TrackView } from '@/components/ui';
import { BRAND } from '@/lib/config';

// SEO landing page for "remove myself from spokeo" searches: the email box above the fold, then the opt-out step by step.
// The opt-out steps, the 24-48 hour processing time and the notes on reappearing were checked on spokeo.com/optout in
// December 2026, and match the Spokeo entry in app/delete-data-brokers/page.tsx. Keep to them: no other Spokeo features,
// phone numbers or emails. What it says about Mirror must match that page too: Mirror never removes anything itself. No prices.
const TITLE = 'How to Remove Yourself From Spokeo: Step-by-Step Opt-Out';
const DESCRIPTION =
  'Remove yourself from Spokeo for free: find every listing, copy its URL, submit it at spokeo.com/optout and confirm by email. Plus why listings come back.';
const IMAGE = { url: '/og.png', width: 1200, height: 630, alt: TITLE };

const OPT_OUT = 'https://www.spokeo.com/optout';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/remove-from-spokeo' },
  // A page's openGraph replaces the layout's whole object, so the shared parts are repeated here.
  openGraph: { type: 'article', url: '/remove-from-spokeo', title: TITLE, description: DESCRIPTION, images: [IMAGE] },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION, images: [IMAGE] },
};

const ext = { target: '_blank', rel: 'noopener noreferrer', className: 'link' } as const;
const mono = 'break-all font-mono text-[15px] text-ink';

const STEPS: [string, React.ReactNode][] = [
  [
    'Find your listing on Spokeo',
    <>Search your full name on Spokeo, together with the state or city you live in. Open the result that matches you, and compare the details shown with your own to be sure it is you. If more than one result is you, open each of them.</>,
  ],
  [
    'Copy the listing URL',
    <>Copy the address of the listing from your browser&apos;s address bar. A Spokeo listing URL ends in <span className={mono}>/p</span> followed by numbers, like <span className={mono}>spokeo.com/Smith-Sample/Houston/TX/p12345678</span>. That URL is how Spokeo identifies the listing, so copy all of it.</>,
  ],
  [
    'Paste it at spokeo.com/optout with your email',
    <>Go to Spokeo&apos;s opt-out page, <a href={OPT_OUT} {...ext}>spokeo.com/optout</a>. Paste the listing URL, enter an email address you can open right away, and submit the request.</>,
  ],
  [
    'Click the link in the confirmation email',
    <>Spokeo sends a confirmation email to the address you entered. Open it and click the link. The opt-out only goes ahead once you do, so do it straight away, and check your spam or promotions folder if it doesn&apos;t arrive.</>,
  ],
  [
    'Repeat for every other listing',
    <>Each listing has its own URL and has to be opted out on its own. If you found two or three listings, go back to step 2 for each one, and keep a note of every URL you submitted and the date.</>,
  ],
];

const FAQ: [string, string][] = [
  ['Is it free to opt out of Spokeo?', 'Yes. You opt out on Spokeo’s own opt-out page, spokeo.com/optout, with the URL of your listing and an email address. You do not need to buy a report to remove your listing.'],
  ['How long does a Spokeo opt-out take?', 'Spokeo says an opt-out request should be processed in 24 to 48 hours. The request needs your confirmation, so click the link in the confirmation email straight away.'],
  ['I have more than one Spokeo listing. Do I opt out of each one?', 'Yes. Each listing has its own URL, ending in /p followed by numbers, and must be opted out individually. Submit every URL separately and confirm each request through its email.'],
  ['Why did my Spokeo listing come back?', 'Spokeo says information may reappear later as it receives new records. A new record can also show up as a new listing with a different URL. Search yourself again every few months and repeat the opt-out for anything new.'],
  ['Does opting out of Spokeo remove me from other sites?', 'No. Spokeo says opting out does not remove your information from its original source, and the same information may appear on other sites. Other people-search sites have their own opt-out pages.'],
  [`Does ${BRAND} remove my data from Spokeo?`, `No. ${BRAND} finds where you are listed; it does not remove or delete anything for you and does not contact Spokeo or other sites on your behalf. The full report gives you the removal steps and opt-out link for each people-search listing it finds. You send every request yourself.`],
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

export default function Page() {
  return (
    <>
      <TrackView screen="seo_remove_from_spokeo" />
      <HeroStage
        title="Remove yourself from Spokeo."
        sub="Opt out of Spokeo for free, then find the other sites that list you. Type your email for the free 30-second scan. No card."
        form={
          <div className="min-w-0">
            <HeroForm hook={null} refCode="seo-spokeo" />
            <p className="mt-3 max-w-[52ch] text-pretty text-[14px] leading-snug text-mute">After the scan you get a privacy score you can share. It shows only the score and counts, never your email.</p>
          </div>
        }
      />

      <article>
        <Part title="What Spokeo shows about you">
          <p>Spokeo is a people-search site. Anyone can type in a name and get a listing that pulls together what public records and other data sources say about a person: details such as an age, current and past addresses, phone numbers, relatives and more.</p>
          <p>You don&apos;t have to have signed up for anything to be listed. Spokeo&apos;s listings come from the records it receives, not from anything you gave it, which is also why a listing can change or reappear over time.</p>
          <p>
            The good news is that the opt-out is free and takes a few minutes per listing. The catch is that you have to find every listing yourself, and opting out of Spokeo does nothing about the other people-search sites. For those, see{' '}
            <Link href="/delete-data-brokers" className="link">how to remove yourself from data brokers</Link>.
          </p>
        </Part>

        <Part title="First, find all your listings">
          <p>Spokeo&apos;s opt-out works one listing at a time, using the listing&apos;s URL. So before you start, find every listing that is you. A few habits make that easier:</p>
          <ul className="list-disc space-y-2 pl-5 marker:text-mute">
            <li><b className="font-semibold text-ink">Use a private window.</b> A private or incognito window keeps your own history and sign-ins from shaping what you see, so you see roughly what a stranger would.</li>
            <li><b className="font-semibold text-ink">Try your old cities.</b> If you have moved, search your name with each city or state you have lived in. An old address can sit on a separate listing.</li>
            <li><b className="font-semibold text-ink">Try other versions of your name.</b> A maiden name, a middle name, a nickname or a common misspelling can each turn up another listing.</li>
            <li><b className="font-semibold text-ink">Write it down.</b> Keep a list of every listing URL you find, so you can tick each one off and check it again later.</li>
          </ul>
        </Part>

        <Part title="How to opt out of Spokeo, step by step">
          <p>
            The whole process runs through one page: <a href={OPT_OUT} {...ext}>spokeo.com/optout</a>. Have your listing URLs and your email inbox open.
          </p>
          <ol className="space-y-7">
            {STEPS.map(([name, body], i) => (
              <li key={name} className="grid grid-cols-[2rem_1fr] gap-x-3">
                <span className="num pt-1.5 text-[15px] text-mute" aria-hidden>{String(i + 1).padStart(2, '0')}</span>
                <div className="min-w-0">
                  <H3>{name}</H3>
                  <p className="mt-1.5">{body}</p>
                </div>
              </li>
            ))}
          </ol>
          <p>If the opt-out page looks different from what is described here, follow Spokeo&apos;s current instructions on that page.</p>
        </Part>

        <Part title="How long it takes">
          <p>Spokeo says an opt-out request should be processed in 24 to 48 hours. The request needs your confirmation through the email link, so if a listing is still up days later, first check that you clicked it.</p>
          <p>After a couple of days, search your name again in a private window and open the listing URLs you submitted. If one is still showing, check that you confirmed that request, then submit it again.</p>
        </Part>

        <Part title="Why it can come back">
          <p>An opt-out is not permanent. Spokeo says information may reappear later as it receives new records. A move, a new phone number or a fresh batch of public records can produce a new listing with a new URL, which your earlier opt-out does not cover.</p>
          <p>Spokeo also says that opting out does not remove your information from its original source, and that the same information may appear on other sites. Removing the listing on Spokeo hides it there; it does not delete the records behind it.</p>
          <p>The practical answer is routine. Put a reminder in your calendar to search yourself again in a few months, open your list of old URLs, and repeat the opt-out for anything new.</p>
        </Part>

        <section className="hairline-t mt-16 grid gap-x-14 gap-y-6 pt-10 md:mt-24 md:pt-14 lg:grid-cols-[1fr_1.45fr]">
          <h2 className="section-title max-w-[16ch]">You’re probably on other sites too</h2>
          <div className="min-w-0 max-w-[62ch] space-y-5 text-pretty text-[16px] leading-[1.7] text-silver md:text-[17px]">
            <p>If Spokeo lists you, other people-search sites very likely do too, and each one has its own opt-out. That is where most of the work is: knowing which sites to look at.</p>
            <p>{BRAND} is a scan, not a removal service. The free 30-second scan needs only your email and no card. It searches well-known people-search sites for listings under the name your address spells out, looks for accounts tied to your address and checks a breach index. The full report goes deeper and gives you the opt-out link and steps for each people-search listing it finds. It does not remove anything or contact any site for you; you send every request yourself.</p>
            <p>
              To do it all by hand, follow the <Link href="/delete-data-brokers" className="link">opt-out guide for Whitepages, BeenVerified and other data brokers</Link>. For search results, see how to <Link href="/remove-personal-info-from-google" className="link">remove your personal info from Google</Link>, and for the wider picture, how to <Link href="/check-digital-footprint" className="link">check your digital footprint</Link>. Thinking of paying someone to do it? Here is <Link href="/incogni-vs-deleteme" className="link">Incogni vs DeleteMe, compared</Link>.
            </p>
            <a href="#email" className="btn-primary mt-2 sm:max-w-[320px]">Scan my email</a>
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
