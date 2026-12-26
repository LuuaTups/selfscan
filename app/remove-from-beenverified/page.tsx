import type { Metadata } from 'next';
import Link from 'next/link';
import { HeroForm } from '../HeroForm';
import { Footer } from '@/components/Footer';
import { HeroStage } from '@/components/HeroStage';
import { Faq } from '@/components/Faq';
import { TrackView } from '@/components/ui';
import { BRAND } from '@/lib/config';

// SEO landing page for "beenverified opt out" searches: the email box above the fold, then the opt-out step by step.
// The FAQ quotes (no membership, never pay, 24 hours, one record per online request, reappearing records, own site only,
// privacy@beenverified.com) are from beenverified.com/faq (live, 24 December 2026) and the official opt-out app's own texts
// (/workspace/seo32/facts.md, section 2). The steps are "as described on BeenVerified's opt-out page": don't add a check
// date to them, and don't add search fields the facts don't name. Mirror never removes anything itself. No prices.
const TITLE = 'BeenVerified Opt-Out: How to Remove Your Record Step by Step';
const DESCRIPTION =
  'BeenVerified opt-out step by step: search your record, select it, verify by email. No membership, no payment, about 24 hours, and what to do with extra records.';
const IMAGE = { url: '/og.png', width: 1200, height: 630, alt: TITLE };

const OPT_OUT = 'https://www.beenverified.com/svc/optout/search/optouts';
const PRIVACY = 'privacy@beenverified.com';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/remove-from-beenverified' },
  // A page's openGraph replaces the layout's whole object, so the shared parts are repeated here.
  openGraph: { type: 'article', url: '/remove-from-beenverified', title: TITLE, description: DESCRIPTION, images: [IMAGE] },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION, images: [IMAGE] },
};

const ext = { target: '_blank', rel: 'noopener noreferrer', className: 'link' } as const;
const q = 'text-ink';
const mail = <a href={`mailto:${PRIVACY}`} className="link break-all">{PRIVACY}</a>;

const STEPS: [string, React.ReactNode][] = [
  [
    'Open the opt-out search',
    <>Go to <a href={OPT_OUT} {...ext}>BeenVerified&apos;s opt-out page</a>. It opens with <span className={q}>“Start by searching for your record here.”</span> This is the page BeenVerified&apos;s own FAQ links to as its “easy instructions” for removing your information from its people search results.</>,
  ],
  [
    'Search for your record',
    <>Use the search form on that page to look yourself up in BeenVerified&apos;s database. If you have lived in more than one place or used more than one name, note which version the record shows; you may need that later.</>,
  ],
  [
    'Select the record that is you',
    <>From the results, select the record you want to opt out. Check the details against your own before you pick it: the online request covers the one record you select, so choose the one that is really you.</>,
  ],
  [
    'Enter your email and click Send Verification Email',
    <>On <span className={q}>“Submit Your Opt-Out Request”</span>, enter an email address you can open right away and click <span className={q}>Send Verification Email</span>. BeenVerified says it <span className={q}>“only will use your email address to send you an email to verify your request to opt out.”</span></>,
  ],
  [
    'Click the link in the verification email',
    <>Open the email and click the link to confirm the request. Until you do, the request isn&apos;t confirmed, so check your spam and promotions folders if nothing arrives.</>,
  ],
  [
    'Wait for the confirmation email',
    <>After you verify, BeenVerified sends a second email confirming that the record you selected has been opted out. Keep it: it is your record of the request, and the 24-hour clock below starts from it.</>,
  ],
];

const FAQ: [string, string][] = [
  ['Do I have to be a BeenVerified member to opt out?', 'No. BeenVerified says you do not have to be a member in order to opt out of its search results. The opt-out runs on a public page: you search for your record, select it and verify by email.'],
  ['Does it cost anything to remove my BeenVerified record?', 'No. In BeenVerified’s own words, you never have to pay for the removal of your own record from its search results.'],
  ['How long does the BeenVerified opt-out take?', 'Once you receive the email confirming your request was processed, BeenVerified says the change shows the next time its server refreshes, which in most cases takes 24 hours. Then search your name again; you may need to clear your browser history first, because cached results can still show the old record.'],
  ['I found several BeenVerified records about me. What now?', `The online process removes one record per request. BeenVerified says that if you find more than one record about you, you should contact ${PRIVACY} and it will help.`],
  ['Can my BeenVerified record come back?', 'The record you opted out stops appearing in those search results. But BeenVerified says different information about you can appear later if it can’t be conclusively matched to what you opted out, and your name might appear in its other search services. You can opt out of new records too.'],
  [`Does ${BRAND} opt me out of BeenVerified?`, `No. ${BRAND} shows what is publicly out there about you and, in the full report, gives you the opt-out link and steps for each people-search listing it finds. It does not remove anything and does not contact BeenVerified or any other site on your behalf.`],
];

const JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQ.map(([question, a]) => ({ '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: a } })),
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
      <TrackView screen="seo_remove_from_beenverified" />
      <HeroStage
        title="Remove yourself from BeenVerified."
        sub="No membership, no payment: search, select your record, confirm by email. Then type your email for the free 30-second scan of other sites. No card."
        form={
          <div className="min-w-0">
            <HeroForm hook={null} refCode="seo-beenverified" />
            <p className="mt-3 max-w-[52ch] text-pretty text-[14px] leading-snug text-mute">After the scan you get a privacy score you can share. It shows only the score and counts, never your email.</p>
          </div>
        }
      />

      <article>
        <Part title="What to know before you opt out">
          <p>BeenVerified&apos;s FAQ puts it simply: if you see your information in its people search results and don&apos;t want it to show up any more, <span className={q}>“no problem.”</span> It offers an opt-out that removes that information from its people search results.</p>
          <p>Three answers from BeenVerified&apos;s own opt-out FAQ are worth knowing before you start, because they are where most people hesitate:</p>
          <ul className="list-disc space-y-2 pl-5 marker:text-mute">
            <li><b className="font-semibold text-ink">You don&apos;t need to be a member.</b> <span className={q}>“No, you do not have to be a member of BeenVerified in order to opt-out.”</span></li>
            <li><b className="font-semibold text-ink">You never pay.</b> <span className={q}>“No, you never have to pay for the removal of your own record.”</span></li>
            <li><b className="font-semibold text-ink">One record per online request.</b> The online form removes a single record. More than one needs an email; see below.</li>
          </ul>
          <p>All you need is a few minutes and an email inbox you can open.</p>
        </Part>

        <Part title="How to opt out of BeenVerified, step by step">
          <p>These are the steps as described on BeenVerified&apos;s opt-out page. In its words: search the database, select the record, confirm through the verification email, and BeenVerified then emails you that the record has been opted out.</p>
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
          <p>If the opt-out page looks different when you visit, follow BeenVerified&apos;s current instructions there.</p>
        </Part>

        <Part title="How long it takes">
          <p>The clock starts with the second email, the one confirming BeenVerified has processed your request. From then, BeenVerified says the change shows <span className={q}>“the next time our server refreshes. In most cases, this will take 24 hours to take effect.”</span></p>
          <p>To check, wait about 24 hours and type your name back into the opt-out search. If the record still appears, clear your browser history and try again: BeenVerified notes that cached results in your browser can keep showing the old record after it is gone.</p>
        </Part>

        <Part title="More than one record about you">
          <p>It is common to have more than one. BeenVerified says new records can be created when the data differs enough: different spellings, initials, combinations of information or addresses.</p>
          <p>The online process takes only one. BeenVerified says that, <span className={q}>“in order to prevent fraud and protect the integrity of our Do Not Sell My Info/Opt-Out process, we only permit you to remove one record”</span> through it. For any others, email {mail}, and it says it will be happy to help.</p>
          <p>When you write, say which record you already removed online and describe the other records you found, for example the spelling or address each one shows, so they can be matched.</p>
          <p>BeenVerified also says covered persons under Daniel&apos;s Law (judges, prosecutors, law enforcement and their household family) can email {mail}.</p>
        </Part>

        <Part title="Can it come back?">
          <p>Yes, in a few ways, and BeenVerified is upfront about each:</p>
          <div className="space-y-6">
            <div>
              <H3>New, unmatched records</H3>
              <p className="mt-1.5">Different information about you might appear later because it <span className={q}>“can&apos;t conclusively be associated with the information you previously opted out”</span>. You can opt that out too, online or through {mail}.</p>
            </div>
            <div>
              <H3>Other search types</H3>
              <p className="mt-1.5">Your opted-out record stops appearing in those search results, but BeenVerified says your name might still appear in the other search services it offers.</p>
            </div>
            <div>
              <H3>Other websites</H3>
              <p className="mt-1.5"><span className={q}>“We can only remove the records from our own site. We did not create the data and it is possible that your information may appear on other websites.”</span></p>
            </div>
          </div>
          <p>So treat the opt-out as something to check on. Note the date you did it, and search your name again every few months.</p>
        </Part>

        <section className="hairline-t mt-16 grid gap-x-14 gap-y-6 pt-10 md:mt-24 md:pt-14 lg:grid-cols-[1fr_1.45fr]">
          <h2 className="section-title max-w-[16ch]">Check the other people-search sites</h2>
          <div className="min-w-0 max-w-[62ch] space-y-5 text-pretty text-[16px] leading-[1.7] text-silver md:text-[17px]">
            <p>BeenVerified says it itself: your information may appear on other websites. Each of those has its own opt-out, and the slow part is finding them.</p>
            <p>{BRAND} does the finding. The free 30-second scan needs only your email and no card. It shows what is publicly out there about you, including listings on well-known people-search sites under the name your address spells out. The full report gives you the opt-out link and steps for each people-search listing it finds. {BRAND} does not remove anything or contact any site for you; you send every request yourself.</p>
            <p>
              Guides for the next sites: <Link href="/remove-from-whitepages" className="link">Whitepages</Link>, <Link href="/remove-from-spokeo" className="link">Spokeo</Link>, <Link href="/remove-from-fastpeoplesearch" className="link">FastPeopleSearch</Link>, <Link href="/remove-from-radaris" className="link">Radaris</Link> and <Link href="/remove-from-mylife" className="link">MyLife</Link>. Or start with the overview: <Link href="/delete-data-brokers" className="link">how to remove yourself from data brokers</Link>.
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
