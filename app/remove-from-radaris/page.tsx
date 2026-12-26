import type { Metadata } from 'next';
import Link from 'next/link';
import { HeroForm } from '../HeroForm';
import { Footer } from '@/components/Footer';
import { HeroStage } from '@/components/HeroStage';
import { Faq } from '@/components/Faq';
import { TrackView } from '@/components/ui';
import { BRAND } from '@/lib/config';

// SEO landing page for "radaris opt out" / "how to remove yourself from radaris" searches: the email box above the fold,
// then the opt-out on radaris.com/control-privacy. The page texts, the "courtesy" quote, the link + confirmation code email
// and the 30–60 minute processing time are from the official page (Wayback snapshot of 18 December 2026;
// /workspace/seo32/facts.md, section 4). Keep to them: the facts don't say whether an account is needed, so this page
// doesn't claim either way, and the advice on name variations is our advice, not a Radaris statement.
// Mirror never removes anything itself. No prices.
const TITLE = 'How to Remove Yourself From Radaris: Opt-Out Steps and Timing';
const DESCRIPTION =
  'Remove yourself from Radaris on its control-privacy page: find your page URL, confirm it is yours, then click the emailed confirmation link. Usually 30–60 min.';
const IMAGE = { url: '/og.png', width: 1200, height: 630, alt: TITLE };

const OPT_OUT = 'https://radaris.com/control-privacy';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/remove-from-radaris' },
  // A page's openGraph replaces the layout's whole object, so the shared parts are repeated here.
  openGraph: { type: 'article', url: '/remove-from-radaris', title: TITLE, description: DESCRIPTION, images: [IMAGE] },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION, images: [IMAGE] },
};

const ext = { target: '_blank', rel: 'noopener noreferrer', className: 'link' } as const;
const q = 'text-ink';

const STEPS: [string, React.ReactNode][] = [
  [
    'Open radaris.com/control-privacy',
    <>Go to <a href={OPT_OUT} {...ext}>radaris.com/control-privacy</a>, titled <span className={q}>“Manage Your Privacy on Radaris”</span>. This is Radaris&apos;s own <span className={q}>“Information Control &amp; Removal Service”</span> page. Work from this page rather than from a removal link somewhere else.</>,
  ],
  [
    'Identify your personal page',
    <>Under <span className={q}>“Please identify your personal page”</span>, find the page that is you, or use <span className={q}>“Or Enter URL of your page”</span> and paste the URL you copied earlier. Pasting the URL is the surest way to point at the exact page.</>,
  ],
  [
    'Confirm it is your information',
    <>Tick <span className={q}>“I confirm the information I would like to remove is my personal information.”</span> Read the page details once more before you do: it should be you, not someone with the same name.</>,
  ],
  [
    'Click Start Removing',
    <>Click <span className={q}>Start Removing</span>. You move on to <span className={q}>“Begin verification”</span>, which shows the <span className={q}>“Information to remove”</span> so you can check it is the right page.</>,
  ],
  [
    'Enter your email',
    <>In <span className={q}>“Your email”</span>, give an address you can open now. Radaris says: <span className={q}>“We will send you a link and confirmation code. This email will be served also for reference and status control.”</span></>,
  ],
  [
    'Click the confirmation link',
    <>Open the email and click the confirmation link. In Radaris&apos;s words, <span className={q}>“Please check your email and click on confirmation link to complete the removal.”</span> The removal isn&apos;t complete until you do.</>,
  ],
];

const FAQ: [string, string][] = [
  ['Where is the Radaris opt-out page?', 'It is radaris.com/control-privacy, titled “Manage Your Privacy on Radaris”. There you identify your page or paste its URL, confirm it is your information, click Start Removing, and verify by email.'],
  ['Do I need a Radaris account to opt out?', 'Radaris’s control-privacy page asks you to identify your page and give an email address, where it sends a link and a confirmation code. Those are the details to have ready; follow whatever the page asks for when you visit.'],
  ['How long does Radaris take to remove my page?', 'Radaris says processing usually takes about 30–60 minutes, and in rare cases may take a little more time. The removal is only complete once you click the confirmation link in the email.'],
  ['What is the Radaris confirmation code email for?', 'Radaris emails you a link and a confirmation code. You click the link to complete the removal. Radaris says the same email also serves for reference and status control, so keep it until your page is gone.'],
  ['Does removing myself from Radaris remove me from other sites?', 'No. Radaris says it can only remove the records from its own site, and that your information may appear on other websites. Each of those has its own opt-out.'],
  [`Will ${BRAND} remove my Radaris page for me?`, `No. ${BRAND} shows what is publicly out there about you, and the full report gives you the opt-out link and steps for each people-search listing it finds. It does not remove anything and does not contact Radaris or any other site on your behalf.`],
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
      <TrackView screen="seo_remove_from_radaris" />
      <HeroStage
        title="Remove yourself from Radaris."
        sub="Paste your page URL, confirm by email, and it's usually done in 30–60 minutes. Then type your email for the free 30-second scan of other sites. No card."
        form={
          <div className="min-w-0">
            <HeroForm hook={null} refCode="seo-radaris" />
            <p className="mt-3 max-w-[52ch] text-pretty text-[14px] leading-snug text-mute">After the scan you get a privacy score you can share. It shows only the score and counts, never your email.</p>
          </div>
        }
      />

      <article>
        <Part title="Radaris removes it “as a courtesy”">
          <p>Radaris is a people-search site, and its removal page opens with an unusually frank statement of where it stands:</p>
          <p className="border-l border-line pl-4 italic">“Federal law does not require data brokers to delete publicly available information as it is deemed public. However, on Radaris, we offer the option to remove it as a courtesy.”</p>
          <p>Whatever you make of the framing, the practical point is good news: Radaris has its own removal flow at <a href={OPT_OUT} {...ext}>radaris.com/control-privacy</a>, it works from the URL of your page, and Radaris says processing usually takes under an hour. The same page also mentions CCPA opt-out requests separately, for people using that route.</p>
        </Part>

        <Part title="Find your Radaris page and copy its URL">
          <p>The removal form can take the exact address of your page. Radaris explains how to get it: <span className={q}>“You can find the URL of your page by running a search on Radaris.com. When you find it, copy and paste the URL into this form.”</span></p>
          <ul className="list-disc space-y-2 pl-5 marker:text-mute">
            <li><b className="font-semibold text-ink">Search your name on Radaris.com.</b> A private window keeps your own history out of it.</li>
            <li><b className="font-semibold text-ink">Open the page that is you.</b> Compare the details with your own before you copy anything.</li>
            <li><b className="font-semibold text-ink">Copy the full URL</b> from the address bar of that page, not from the search results.</li>
            <li><b className="font-semibold text-ink">Keep a list.</b> Write down each URL you submit and the date.</li>
          </ul>
        </Part>

        <Part title="How to opt out of Radaris, step by step">
          <p>Have your page URL and your inbox open. The labels below are the ones Radaris uses on the page.</p>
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
          <p>If the page looks different when you visit, follow the current instructions on it.</p>
        </Part>

        <Part title="How long it takes">
          <p>Radaris is one of the quicker ones. It says: <span className={q}>“Processing usually takes about 30–60 minutes. In rare cases, it may take a little more time.”</span></p>
          <p>Count from when you click the confirmation link, since Radaris says that is what completes the removal, not from when you enter your email. If an hour or two later your page is still up, check that you clicked the link, and look at the email Radaris sent: Radaris says it serves for reference and status control. Then open your page URL again in a private window, since your browser may be showing a saved copy.</p>
        </Part>

        <Part title="Check for more than one page">
          <p>Opting out one page doesn&apos;t tell you whether there are others. People-search sites often hold more than one page for the same person, so before you call it done, search Radaris again with the variations of your name:</p>
          <ul className="list-disc space-y-2 pl-5 marker:text-mute">
            <li>with and without your middle name or initial</li>
            <li>a maiden name, a former married name or a nickname</li>
            <li>common misspellings of your surname</li>
            <li>the cities and states you lived in before</li>
          </ul>
          <p>If another page is you, repeat the steps with its URL. Each request has its own email and confirmation link.</p>
        </Part>

        <section className="hairline-t mt-16 grid gap-x-14 gap-y-6 pt-10 md:mt-24 md:pt-14 lg:grid-cols-[1fr_1.45fr]">
          <h2 className="section-title max-w-[16ch]">Radaris only removes its own pages</h2>
          <div className="min-w-0 max-w-[62ch] space-y-5 text-pretty text-[16px] leading-[1.7] text-silver md:text-[17px]">
            <p>Radaris is clear about the limit: <span className={q}>“we can only remove the records from our own site. However it is possible that your information may appear on other websites.”</span> Each of those other sites has an opt-out of its own.</p>
            <p>{BRAND} helps with the finding. The free 30-second scan needs only your email and no card, and shows what is publicly out there about you, including listings on well-known people-search sites under the name your address spells out. The full report gives you the opt-out link and steps for each people-search listing it finds. It does not remove anything or contact any site for you; you send every request yourself.</p>
            <p>
              Next guides: <Link href="/remove-from-fastpeoplesearch" className="link">FastPeopleSearch</Link>, <Link href="/remove-from-spokeo" className="link">Spokeo</Link>, <Link href="/remove-from-whitepages" className="link">Whitepages</Link>, <Link href="/remove-from-beenverified" className="link">BeenVerified</Link> and <Link href="/remove-from-mylife" className="link">MyLife</Link>. The overview of every site is in <Link href="/delete-data-brokers" className="link">how to remove yourself from data brokers</Link>.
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
