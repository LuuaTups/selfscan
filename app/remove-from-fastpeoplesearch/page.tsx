import type { Metadata } from 'next';
import Link from 'next/link';
import { HeroForm } from '../HeroForm';
import { Footer } from '@/components/Footer';
import { HeroStage } from '@/components/HeroStage';
import { Faq } from '@/components/Faq';
import { TrackView } from '@/components/ui';
import { BRAND } from '@/lib/config';

// SEO landing page for "fastpeoplesearch opt out" searches: the email box above the fold, then the opt-out step by step.
// The four directions, the 24-hour link expiry, "allow 3 days", the note on inaccurate information and the form fields are
// from the official opt-out start page (Wayback snapshot of 21 December 2026; /workspace/seo32/facts.md, section 3). Keep to
// them. Do not link /remove-from-truepeoplesearch: that page isn't built. Mirror never removes anything itself. No prices.
const TITLE = 'FastPeopleSearch Opt-Out: Remove Your Record in 4 Steps';
const DESCRIPTION =
  'FastPeopleSearch opt-out in 4 steps: request the emailed link, click it within 24 hours, fill the form to match your record, then allow 3 days for removal.';
const IMAGE = { url: '/og.png', width: 1200, height: 630, alt: TITLE };

const OPT_OUT = 'https://www.fastpeoplesearch.com/optout';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/remove-from-fastpeoplesearch' },
  // A page's openGraph replaces the layout's whole object, so the shared parts are repeated here.
  openGraph: { type: 'article', url: '/remove-from-fastpeoplesearch', title: TITLE, description: DESCRIPTION, images: [IMAGE] },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION, images: [IMAGE] },
};

const ext = { target: '_blank', rel: 'noopener noreferrer', className: 'link' } as const;
const q = 'text-ink';

/** [short name, FastPeopleSearch's own direction, what it means in practice]. */
const STEPS: [string, string, React.ReactNode][] = [
  [
    'Ask for the opt-out link',
    'Enter your email address and name and complete the captcha below. We will send a link to your email address that will take you to the opt-out form.',
    <>This first page is only a gate: it doesn&apos;t remove anything yet. Use an email address you can open on the same day, because the link it sends has a deadline.</>,
  ],
  [
    'Click the link in your email',
    'Click the link sent to your email. It may take some time to arrive. If you wait more than 24 hours to click this link you will need to request a new one.',
    <>Give it a while and check your spam and promotions folders. Once it arrives, click it the same day. After 24 hours it no longer works, and you go back to step one for a new link.</>,
  ],
  [
    'Fill in the opt-out form',
    'Enter your information on the form. This should match the information on the record you want removed.',
    <>This is the step that decides whether the right record comes down. Copy details as your FastPeopleSearch record shows them, which is why it helps to look yourself up first.</>,
  ],
  [
    'Check the confirmation',
    'You will be taken to a confirmation page verifying that we have received your request and it is being processed. You will also receive a confirmation email. Please allow 3 days for your record to be fully removed from our site.',
    <>Keep the confirmation email with the date. It is your proof the request went in, and your reminder of when to check again.</>,
  ],
];

const FAQ: [string, string][] = [
  ['Where is the FastPeopleSearch opt-out page?', 'Start at fastpeoplesearch.com/optout. It redirects to privacy.fastpeoplesearch.com, to a page headed “Do Not Sell/Right to Opt-out”, where you enter your name and email to get the link to the opt-out form.'],
  ['How long does the FastPeopleSearch email link last?', 'FastPeopleSearch says that if you wait more than 24 hours to click the link, you will need to request a new one. It also warns the email may take some time to arrive, so check spam folders before asking for another.'],
  ['How long until my record is removed?', 'After you submit the form, you see a confirmation page and get a confirmation email. FastPeopleSearch asks you to allow 3 days for your record to be fully removed from its site.'],
  ['Can someone else opt out for me?', 'Yes. The form asks whether you are the subject of the request or an authorized agent of the subject. When an agent submits it, FastPeopleSearch sends the confirmation of processing to both the agent’s and the subject’s email addresses.'],
  ['Is the FastPeopleSearch opt-out legit?', 'It is FastPeopleSearch’s own page: fastpeoplesearch.com/optout leads to the “Do Not Sell/Right to Opt-out” directions on privacy.fastpeoplesearch.com. Follow the directions there, from the site’s own domain, rather than a form on another website.'],
  [`Can ${BRAND} remove my FastPeopleSearch record?`, `No. ${BRAND} shows what is publicly out there about you, and the full report gives you the opt-out link and steps for each people-search listing it finds. It does not remove anything or contact FastPeopleSearch or any other site for you.`],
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
      <TrackView screen="seo_remove_from_fastpeoplesearch" />
      <HeroStage
        title="Remove yourself from FastPeopleSearch."
        sub="Two emails, one form, about 3 days. Then see where else you're listed: type your email for the free 30-second scan. No card."
        form={
          <div className="min-w-0">
            <HeroForm hook={null} refCode="seo-fastpeoplesearch" />
            <p className="mt-3 max-w-[52ch] text-pretty text-[14px] leading-snug text-mute">After the scan you get a privacy score you can share. It shows only the score and counts, never your email.</p>
          </div>
        }
      />

      <article>
        <Part title="How the opt-out works">
          <p>
            FastPeopleSearch runs its opt-out in two stages. At <a href={OPT_OUT} {...ext}>fastpeoplesearch.com/optout</a>, which redirects to privacy.fastpeoplesearch.com, you give your name and email. FastPeopleSearch emails you a link, and only that link opens the actual opt-out form. You fill in the form, get a confirmation, and wait.
          </p>
          <p>The page is headed <span className={q}>“Do Not Sell/Right to Opt-out”</span> and opens with a line worth taking literally: <span className={q}>“Please carefully follow the directions below to opt-out of the sale of your information.”</span> Two of its directions carry a deadline or a condition, and those are where most opt-outs go wrong.</p>
        </Part>

        <Part title="Look yourself up first">
          <p>The opt-out form asks for information that <span className={q}>“should match the information on the record you want removed.”</span> You can only match it if you have seen it. So before you start, find your record:</p>
          <ul className="list-disc space-y-2 pl-5 marker:text-mute">
            <li><b className="font-semibold text-ink">Search in a private window.</b> It keeps your own sign-ins and history from shaping the results.</li>
            <li><b className="font-semibold text-ink">Note how your name is written.</b> With or without a middle name? A shortened first name? An old surname? Write it down exactly.</li>
            <li><b className="font-semibold text-ink">Check for a second record.</b> Try old cities and other versions of your name. If more than one record is you, plan to go through the opt-out for each one.</li>
          </ul>
        </Part>

        <Part title="The 4 steps, in FastPeopleSearch’s words">
          <p>Each step below quotes the official direction, then what it means when you are actually doing it.</p>
          <ol className="space-y-7">
            {STEPS.map(([name, official, body], i) => (
              <li key={name} className="grid grid-cols-[2rem_1fr] gap-x-3">
                <span className="num pt-1.5 text-[15px] text-mute" aria-hidden>{String(i + 1).padStart(2, '0')}</span>
                <div className="min-w-0">
                  <H3>{name}</H3>
                  <p className="mt-1.5 border-l border-line pl-4 text-[15px] italic md:text-[16px]">“{official}”</p>
                  <p className="mt-3">{body}</p>
                </div>
              </li>
            ))}
          </ol>
          <p>If the page looks different when you visit, follow the directions currently shown on it.</p>
        </Part>

        <Part title="The fields on the form">
          <p>Here is what the start page asks for, so you can have it ready:</p>
          <ul className="list-disc space-y-2 pl-5 marker:text-mute">
            <li><b className="font-semibold text-ink">“I am:”</b> choose <span className={q}>The subject of this request</span> if it is your own record, or <span className={q}>An authorized agent of the subject of the request</span> if you act for someone else.</li>
            <li><b className="font-semibold text-ink">First Name, Middle Name, Last Name.</b> Write them as your record shows them.</li>
            <li><b className="font-semibold text-ink">Email address.</b> Where the link to the opt-out form is sent.</li>
            <li><b className="font-semibold text-ink">A captcha</b> to show you are a person.</li>
            <li><b className="font-semibold text-ink">An authorization checkbox</b> agreeing that FastPeopleSearch can send communications about your request, and certifying that you are the subject or an authorized agent.</li>
          </ul>
          <p>If an authorized agent submits the request, FastPeopleSearch sends the confirmation of processing to both the agent&apos;s and the subject&apos;s email addresses.</p>
        </Part>

        <Part title="How long it takes">
          <p>Three separate waits add up here, and only one of them is in your hands:</p>
          <div className="space-y-6">
            <div>
              <H3>The first email</H3>
              <p className="mt-1.5">FastPeopleSearch says it <span className={q}>“may take some time to arrive.”</span> Check spam before requesting another.</p>
            </div>
            <div>
              <H3>Your 24 hours</H3>
              <p className="mt-1.5">This is the part that is up to you. Click the link within 24 hours, or it stops working and you start again.</p>
            </div>
            <div>
              <H3>The 3 days</H3>
              <p className="mt-1.5">After the confirmation page and email: <span className={q}>“Please allow 3 days for your record to be fully removed from our site.”</span></p>
            </div>
          </div>
          <p>After 3 days, search yourself again in a private window. If the record is still up, check you received the confirmation email, then go through the steps again.</p>
        </Part>

        <Part title="Common mistakes">
          <p>FastPeopleSearch spells out the biggest one in a note under its directions: <span className={q}>“Omitting information or providing inaccurate information on the opt-out form will only hinder the opt-out process. Please fill out the entire form accurately so that we can ensure we remove all your information from our site.”</span></p>
          <p>In practice, that means:</p>
          <ul className="list-disc space-y-2 pl-5 marker:text-mute">
            <li>Don&apos;t leave fields empty to share less. A thin form is harder to match.</li>
            <li>Don&apos;t &quot;correct&quot; your record on the form. If it shows an old spelling, use what it shows, so the form matches the record.</li>
            <li>Don&apos;t sit on the email. A link clicked after 24 hours sends you back to the start.</li>
            <li>Don&apos;t assume one request covers every record. If you found two, check that both are gone after 3 days.</li>
          </ul>
        </Part>

        <section className="hairline-t mt-16 grid gap-x-14 gap-y-6 pt-10 md:mt-24 md:pt-14 lg:grid-cols-[1fr_1.45fr]">
          <h2 className="section-title max-w-[16ch]">Now check the other sites</h2>
          <div className="min-w-0 max-w-[62ch] space-y-5 text-pretty text-[16px] leading-[1.7] text-silver md:text-[17px]">
            <p>FastPeopleSearch is one people-search site among many, and each runs its own opt-out. Knowing which ones list you is most of the work.</p>
            <p>{BRAND} is a scan, not a removal service. The free 30-second scan needs only your email and no card, and shows what is publicly out there about you, including listings on well-known people-search sites under the name your address spells out. The full report gives you the opt-out link and steps for each people-search listing it finds. It does not remove anything or contact any site for you; you send every request yourself.</p>
            <p>
              The next guides: <Link href="/remove-from-whitepages" className="link">remove yourself from Whitepages</Link>, <Link href="/remove-from-spokeo" className="link">Spokeo</Link>, <Link href="/remove-from-beenverified" className="link">BeenVerified</Link>, <Link href="/remove-from-radaris" className="link">Radaris</Link> and <Link href="/remove-from-mylife" className="link">MyLife</Link>, or the full <Link href="/delete-data-brokers" className="link">data broker opt-out guide</Link>.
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
