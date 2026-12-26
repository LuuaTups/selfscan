import type { Metadata } from 'next';
import Link from 'next/link';
import { HeroForm } from '../HeroForm';
import { Footer } from '@/components/Footer';
import { HeroStage } from '@/components/HeroStage';
import { Faq } from '@/components/Faq';
import { TrackView } from '@/components/ui';
import { BRAND } from '@/lib/config';

// SEO landing page for "remove myself from data brokers" searches: the email box above the fold, then an opt-out guide.
// What it says about the 30-second scan must match lib/search/web.ts (free pass) and lib/scanjob.ts → deepScan (after unlocking);
// what it says about the removal steps in the full report must match lib/fixes.ts. Mirror never removes anything itself.
// The opt-out pages and steps below were checked by hand; keep to these sites and URLs. No prices on this page.
const TITLE = 'Remove Yourself From Data Brokers: Opt-Out Steps by Site';
const DESCRIPTION =
  'How to remove yourself from data brokers and people-search sites: find your listings, opt out of Spokeo, Whitepages and more, and keep them from coming back.';
const IMAGE = { url: '/og.png', width: 1200, height: 630, alt: TITLE };

const DROP_URL = 'https://privacy.ca.gov/drop/';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/delete-data-brokers' },
  // A page's openGraph replaces the layout's whole object, so the shared parts are repeated here.
  openGraph: { type: 'article', url: '/delete-data-brokers', title: TITLE, description: DESCRIPTION, images: [IMAGE] },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION, images: [IMAGE] },
};

const ext = { target: '_blank', rel: 'noopener noreferrer', className: 'link' } as const;

/** [site, opt-out URL, the URL as shown, steps]. */
const OPT_OUTS: [string, string, string, React.ReactNode][] = [
  [
    'Spokeo',
    'https://www.spokeo.com/optout',
    'spokeo.com/optout',
    <>Search your name on Spokeo and open your listing. Each listing has its own URL (ending in /p followed by numbers) and must be opted out individually. Paste the URL at the opt-out page with your email, click OPT OUT, then click the link in the confirmation email. Spokeo says requests should be processed in 24 to 48 hours, and that information may reappear as it receives new records. More detail in the <Link href="/remove-from-spokeo" className="link">step-by-step Spokeo opt-out guide</Link>.</>,
  ],
  [
    'Whitepages',
    'https://www.whitepages.com/suppression-requests',
    'whitepages.com/suppression-requests',
    <>Search yourself, open your listing with View Details, confirm it is you and copy its URL. Paste it into the opt-out tool, click Next, verify the details, click Remove Me and pick a reason. Enter a phone number and answer the automated call with the 4-digit code shown on screen. Repeat for any other listings. More detail in the <Link href="/remove-from-whitepages" className="link">step-by-step Whitepages opt-out guide</Link>.</>,
  ],
  [
    'BeenVerified',
    'https://www.beenverified.com/svc/optout/search/optouts',
    'beenverified.com opt-out page',
    <>Open the opt-out page and search your first name, last name and state. Select the record that is you, enter your email, and click the verification link BeenVerified emails you; the opt-out is not complete until you do. The online form removes one record at a time; BeenVerified says to email <a href="mailto:privacy@beenverified.com" className="link">privacy@beenverified.com</a> to remove more than one. Separate opt-outs exist for its property and contact searches. More detail in the <Link href="/remove-from-beenverified" className="link">step-by-step BeenVerified opt-out guide</Link>.</>,
  ],
  [
    'Intelius',
    'https://suppression.peopleconnect.us/login',
    'suppression.peopleconnect.us',
    <>Intelius opt-outs go through the PeopleConnect Suppression Center, which also covers its sister sites TruthFinder, Instant Checkmate and US Search. Enter your email and click the verification link, give your full name, date of birth and a phone number or email you can verify, confirm the report that matches you, and set it to suppressed. Suppression hides your report from name searches; phone, address and email searches are not covered.</>,
  ],
  [
    'PeopleFinders',
    'https://www.peoplefinders.com/opt-out',
    'peoplefinders.com/opt-out',
    <>Open the opt-out page, pass the human check, click Next under Right to Opt-out, enter your name and email and send the request. Open the emailed link within 24 hours and fill in the Record Suppression Form. Street address, city and state are required; add a phone number and date of birth if you can, so it can match your record. Then submit.</>,
  ],
  [
    'Radaris',
    'https://radaris.com/control-privacy',
    'radaris.com/control-privacy',
    <>Search yourself on Radaris and copy your profile URL. Paste it on the privacy page, click Start removing, submit your email and complete the CAPTCHA, then confirm through the email Radaris sends. Repeat for duplicate profiles under variations of your name. More detail in the <Link href="/remove-from-radaris" className="link">step-by-step Radaris opt-out guide</Link>.</>,
  ],
  [
    'TruePeopleSearch',
    'https://www.truepeoplesearch.com/removal',
    'truepeoplesearch.com/removal',
    <>Enter your name and email, choose “The subject of the request”, tick the authorization box, complete the CAPTCHA and click Send Request. Click the emailed link within 24 hours, fill in the removal form so it matches your record, and submit. TruePeopleSearch asks you to allow 3 days. Repeat for each listing.</>,
  ],
  [
    'FastPeopleSearch',
    'https://www.fastpeoplesearch.com/optout',
    'fastpeoplesearch.com/optout',
    <>Choose “the subject of this request”, enter your name and email, tick the box and submit. Click the emailed link within 24 hours, fill in the full form with details that match your record, and submit. Allow about 3 days, then check again. More detail in the <Link href="/remove-from-fastpeoplesearch" className="link">step-by-step FastPeopleSearch opt-out guide</Link>.</>,
  ],
  [
    'MyLife',
    'https://www.mylife.com/privacyrequest',
    'mylife.com/privacyrequest',
    <>Search your name on MyLife, open your profile and copy its URL. Fill in the form (state, name, city, ZIP, email and birth year), pass the email validation step, paste the profile URL, complete the CAPTCHA and submit. Expect a confirmation email. More detail in the <Link href="/remove-from-mylife" className="link">step-by-step MyLife opt-out guide</Link>.</>,
  ],
  [
    'Acxiom',
    'https://www.acxiom.com/optout/',
    'acxiom.com/optout',
    <>Acxiom is a marketing data broker rather than a people-search site, so you won&apos;t find a public profile to look up. On its Opt Out Requests page, use the US individual opt-out request, enter your details and respond to the confirmation email Acxiom sends; without email, you can call the number on that page. Acxiom says the request is processed within two weeks after confirmation. People outside the US use the international contacts listed there.</>,
  ],
];

const FAQ: [string, string][] = [
  ['How do I remove myself from data brokers?', 'Find your listings first: search your full name with your city or state in a private window, and try old names and old cities. Then use each site’s own opt-out page, usually with the URL of your listing and a confirmation email, and repeat for every listing and sister site. Keep a list of where you opted out and when, and check again every few months.'],
  ['Is opting out of people-search sites free?', 'Yes. The major people-search sites let you opt out for free through their own opt-out pages. Some ask you to confirm by email or phone, or to give details such as a date of birth so they can match your record. You do not need to buy a report to remove your listing.'],
  ['How long does a data broker opt-out take?', 'It depends on the site. Spokeo says 24 to 48 hours, TruePeopleSearch and FastPeopleSearch ask you to allow about 3 days, and Acxiom says two weeks after you confirm. Most opt-outs only start once you click the link in the confirmation email.'],
  ['Why did my listing come back?', 'Data brokers rebuild their files from new public records and data feeds, so a listing you removed can reappear, sometimes on a sister site or as a new listing under a variation of your name. One opt-out rarely covers everything. Search yourself again every few months and repeat the opt-outs you need.'],
  ['Can I delete my data from all data brokers at once?', 'If you live in California, yes: under the Delete Act you can use DROP, the state’s Delete Request and Opt-out Platform, to send one deletion request to every registered data broker. Elsewhere there is no single switch, so you opt out of each site separately, using the privacy law of your state or country where it gives you a right to deletion.'],
  [`Does ${BRAND} remove my data from data brokers?`, `No. ${BRAND} finds where you are listed; it does not remove or delete anything for you. The full report gives you the removal steps and opt-out link for each people-search listing it finds, and for sites that take opt-outs by email it opens a ready-written request in your own mail app. You send every request yourself.`],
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
      <TrackView screen="seo_delete_data_brokers" />
      <HeroStage
        title="Remove yourself from data brokers."
        sub="See which people-search sites list you first, then opt out. Type your email to start the free 30-second scan."
        form={<HeroForm hook={null} refCode={null} />}
      />

      <article>
        <Part title="What data brokers and people-search sites are">
          <p>Data brokers are companies that collect information about people and sell it on, mostly for marketing, risk checks and identity verification. Most of them work out of sight.</p>
          <p>People-search sites are the public-facing kind. Anyone can type in a name and see an age, current and past addresses, phone numbers, relatives and more. They compile it from public records, commercial data and other brokers, and they often share data with sister sites.</p>
          <p>Most of them are based in the US, and most list people who never signed up for anything.</p>
        </Part>

        <Part title="First, find your listings">
          <p>You can only opt out of a listing you have found, and most opt-out forms ask for its exact address. So start by searching yourself the way a stranger would.</p>
          <p>Open a private or incognito window and search your full name with your city or state. Check the image results and look past page one. Then try old names, such as a maiden name or a nickname, and the cities you lived in before. Each one can turn up a separate listing.</p>
          <p>Note the URL of every listing that is you, along with the site&apos;s name.</p>
          <p>
            Or type your email at the top of this page. The free scan searches well-known people-search sites for listings under the name your email address spells out, and the deep scan, which runs after you unlock the full report, goes deeper over people-search sites. For the rest of what can be found about you, see{' '}
            <Link href="/check-digital-footprint" className="link">how to check your digital footprint</Link>.
          </p>
        </Part>

        <Part title="How to opt out of the major sites">
          <p>Every opt-out below is free. Most follow the same pattern: find your listing, submit it with your email, then confirm through the link the site sends you. Do the confirmation step straight away, because some links expire within a day.</p>
          <ol className="space-y-7">
            {OPT_OUTS.map(([name, url, shown, body], i) => (
              <li key={name} className="grid grid-cols-[2rem_1fr] gap-x-3">
                <span className="num pt-1.5 text-[15px] text-mute" aria-hidden>{String(i + 1).padStart(2, '0')}</span>
                <div className="min-w-0">
                  <H3>{name}</H3>
                  <p className="mt-1.5 break-words">
                    Opt-out page: <a href={url} {...ext}>{shown}</a>
                  </p>
                  <p className="mt-1.5">{body}</p>
                </div>
              </li>
            ))}
          </ol>
          <p>Opt-out pages and steps change from time to time. If a page looks different from what is described here, follow the site&apos;s current instructions, or look for the “Do Not Sell” or “opt out” link in its footer.</p>
        </Part>

        <Part title="Why listings come back">
          <p>An opt-out is rarely the end of it. Data brokers rebuild their files from new public records and data feeds, so a listing you removed can reappear months later.</p>
          <p>One opt-out also rarely covers everything. Many sites keep several listings for the same person, and sister sites keep their own copies unless the opt-out says it covers them, as the PeopleConnect one does for Intelius, TruthFinder, Instant Checkmate and US Search.</p>
          <p>Keep a simple list: the site, the listing URL and the date you opted out. Search yourself again every few months and repeat the opt-outs you need.</p>
          <p>
            Paid removal services send these requests for you and repeat them on a schedule. If you are weighing one up, here is{' '}
            <Link href="/incogni-vs-deleteme" className="link">Incogni vs DeleteMe, compared</Link>, with Optery alongside.
          </p>
        </Part>

        <Part title="Legal routes">
          <div className="space-y-6">
            <div>
              <H3>California: the CCPA and DROP</H3>
              <p className="mt-1.5">The California Consumer Privacy Act gives California residents the right to ask businesses to delete their personal information and to opt out of its sale. Under California&apos;s Delete Act, California residents can also use <a href={DROP_URL} {...ext}>DROP</a>, the Delete Request and Opt-out Platform, to send one deletion request to every registered data broker at once. Brokers began processing DROP requests in August 2026, and they must keep deleting newly matched data at least every 45 days.</p>
            </div>
            <div>
              <H3>Other US states</H3>
              <p className="mt-1.5">Other US states have their own privacy laws, and several of them also give residents a right to ask for deletion or to opt out of the sale of their data.</p>
            </div>
            <div>
              <H3>The EU and the UK: the right to erasure</H3>
              <p className="mt-1.5">Under the GDPR, people in the EU and the UK have the right to erasure: you can ask a company that holds your personal data to delete it, and it generally must respond within one month.</p>
            </div>
          </div>
          <p>
            Search results can lag behind an opt-out, and Google has its own tools for results that show your contact details. Here is how to{' '}
            <Link href="/remove-personal-info-from-google" className="link">remove your personal info from Google</Link>.
          </p>
        </Part>

        <Part title={`Where ${BRAND} fits in`}>
          <p>{BRAND} finds where you are listed; it does not remove or delete anything for you. Type your email at the top of this page and the free 30-second scan does a first pass. It reads only public pages and never logs in to your accounts. In that time it:</p>
          <ul className="list-disc space-y-2 pl-5 marker:text-mute">
            <li>looks up accounts tied to your email address and the username in it on GitHub, WordPress.com and Stack Overflow</li>
            <li>runs a handful of web searches for your address, your username and the name it spells out, across social networks, sites where old accounts tend to linger and news mentions</li>
            <li>checks your address against the XposedOrNot breach index</li>
            <li>looks for a public Gravatar photo linked to your address</li>
            <li>searches well-known people-search sites for listings under the name your address spells out</li>
          </ul>
          <p>Unlocking the full report runs a deep scan: saved copies on the Wayback Machine, and a deeper pass over forums, pastes, image hosts, people-search sites and news. If a source can&apos;t be reached, it is shown as not checked rather than clean.</p>
          <p>For each people-search finding, the full report gives you the removal steps and the opt-out link. For sites that take opt-outs by email, it opens a ready-written request in your own mail app. You send every request yourself.</p>
        </Part>

        <section className="hairline-t mt-16 grid gap-x-14 gap-y-6 pt-10 md:mt-24 md:pt-14 lg:grid-cols-[1fr_1.45fr]">
          <h2 className="section-title max-w-[16ch]">Find your listings first</h2>
          <div className="min-w-0">
            <p className="max-w-[52ch] text-[16px] leading-[1.7] text-silver md:text-[17px]">Every opt-out starts with knowing where you are listed. It takes an email address and about 30 seconds to see where to begin.</p>
            <a href="#email" className="btn-primary mt-7 sm:max-w-[320px]">Scan my email</a>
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
