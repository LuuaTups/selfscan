import type { Metadata } from 'next';
import Link from 'next/link';
import { HeroForm } from '../HeroForm';
import { Footer } from '@/components/Footer';
import { HeroStage } from '@/components/HeroStage';
import { Faq } from '@/components/Faq';
import { TrackView } from '@/components/ui';
import { BRAND } from '@/lib/config';

// SEO landing page for "remove personal information from google" searches: the email box above the fold, then a step-by-step how-to.
// What it says about the 30-second scan must match lib/search/web.ts (free pass) and lib/scanjob.ts → deepScan (after unlocking);
// what it says about the removal steps in the full report must match lib/fixes.ts. Mirror never removes anything itself.
// No prices on this page.
const TITLE = 'Remove Personal Information From Google: A Practical Guide';
const DESCRIPTION =
  'How to remove personal info from Google: Results about you, removal requests, outdated pages, site owners and people-search opt-outs, step by step.';
const IMAGE = { url: '/og.png', width: 1200, height: 630, alt: TITLE };

// The same two Google pages lib/fixes.ts links from the full report.
const GOOGLE_RESULTS_ABOUT_YOU = 'https://myactivity.google.com/results-about-you';
const GOOGLE_OUTDATED = 'https://search.google.com/search-console/remove-outdated-content';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/remove-personal-info-from-google' },
  // A page's openGraph replaces the layout's whole object, so the shared parts are repeated here.
  openGraph: { type: 'article', url: '/remove-personal-info-from-google', title: TITLE, description: DESCRIPTION, images: [IMAGE] },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION, images: [IMAGE] },
};

const ext = { target: '_blank', rel: 'noopener noreferrer', className: 'link' } as const;

const STEPS: [string, React.ReactNode][] = [
  [
    'Use “Results about you” for your contact details',
    <>
      Google&apos;s <a href={GOOGLE_RESULTS_ABOUT_YOU} {...ext}>Results about you</a> tool, in your Google account, lets you ask for search results to be removed when they show your contact details: your phone number, your home address or your email address. You tell it what to look for, review the results it finds and send a removal request for each one. It can also keep watching and let you know when new results with those details appear.
    </>,
  ],
  [
    'Request removal of sensitive personal information',
    <>
      For more serious cases, look for Google&apos;s help page on removing personal information from Google Search. It has request forms for things like doxxing (your contact details shared with intent to harm), personal identifying information such as ID numbers or some bank and card details, and explicit or intimate images shared without your consent. Explain clearly what the page shows and why it puts you at risk, and include the exact addresses of the pages and the search results.
    </>,
  ],
  [
    'Clear old snippets with “Remove outdated content”',
    <>
      Sometimes the page has already changed or been deleted, but Google still shows the old title, the old snippet or a cached version. The <a href={GOOGLE_OUTDATED} {...ext}>Remove outdated content</a> tool is for exactly that. Paste in the address of the page and Google checks whether it really has changed. It only works once the page itself is fixed: it updates Google&apos;s copy, it doesn&apos;t touch the site.
    </>,
  ],
];

const FAQ: [string, string][] = [
  ['Can I remove my personal information from Google?', 'Often, yes, but not always. Google lets you request removal of results that show your phone number, home address or email address through its Results about you tool, and has separate request forms for doxxing, ID numbers, some financial details and explicit images shared without consent. Google reviews each request and may decline it. For most other pages, the lasting fix is to get the page itself changed or taken down.'],
  ['Does removing a result from Google delete the page?', 'No. Google can only drop a page from its search results. The page stays on the site, and it can still be found through other search engines, links or the site itself. To make it go away, ask the site owner to remove it, or delete it yourself if it is your own account or post.'],
  ['How long does removal take?', 'It varies. Google requests and people-search opt-outs can take days or weeks, and some need you to confirm by email first. Site owners answer in their own time, if at all. Keep a list of what you asked for and when, and check back.'],
  ['Why did my information come back?', 'People-search sites rebuild their listings from new data, so a listing you removed can reappear, sometimes on a sister site. New pages can also be published at any time. Search yourself again every few months and repeat the opt-outs you need.'],
  [`Can ${BRAND} remove my information from Google?`, `No. ${BRAND} finds what is out there; it does not remove anything itself, and nobody can guarantee removal from Google or anywhere else. The free 30-second scan is a first pass. The full report gives you, for each finding, the steps to remove or hide it and, for people-search sites, the opt-out link. You send the requests yourself.`],
  ['What does the 30-second scan check?', 'Accounts tied to your email and username on GitHub, WordPress.com and Stack Overflow, a handful of web searches across social and old-account sites and news mentions, a breach index lookup for your address, a Gravatar photo linked to it, and people-search sites for the name your address spells out. Saved copies on the Wayback Machine and a deeper pass over forums, pastes, image hosts, people-search sites and news are part of the deep scan, which runs only after you unlock the full report.'],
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
      <TrackView screen="seo_remove_from_google" />
      <HeroStage
        title="Remove your personal info from Google."
        sub="Find what is out there first, then remove it. Type your email to see the trail a stranger could follow."
        form={<HeroForm hook={null} refCode={null} />}
      />

      <article>
        <Part title="First, see what is actually out there">
          <p>Before you remove anything, it helps to know what you are dealing with. What does the internet actually know about you? Most people guess, and most people guess wrong in both directions: the thing they worried about is buried on page five, and something they had forgotten entirely sits near the top.</p>
          <p>Start by searching yourself the way a stranger would. Open a private or incognito window, search your full name in quotes, then add your city, your employer or your school. Search every email address you have used and every old username you can remember. Check the image results, and look past page one. Keep a list of every page you want gone, with its full address: every removal request below asks for it.</p>
          <p>
            Google, though, is only the surface. It shows you pages, not where your details came from or which old accounts are still quietly tied to your email. For a fuller picture of that wider trail, see{' '}
            <Link href="/check-digital-footprint" className="link">how to check your digital footprint</Link>, or type your email at the top of this page.
          </p>
        </Part>

        <Part title="Google’s own removal tools">
          <p>Google offers a few ways to ask it to stop showing a result. They are free, and they work best for specific kinds of information. Google decides each request itself, and it can say no, especially when the information is in the news, of public interest or published by an official source.</p>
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
          <p>One thing to keep in mind with all three: removing a result from Google does not delete the page. It is still on the site, still reachable through other search engines and links, and it can turn up in Google again under a different address. That is why the next step matters most.</p>
        </Part>

        <Part title="Fix it at the source">
          <p>Google results are a window onto the web. If the page goes, the result goes with it, everywhere. This is slower than a form, but it is the only fix that lasts.</p>
          <div className="space-y-6">
            <div>
              <H3>Ask the site owner to take it down</H3>
              <p className="mt-1.5">Look for a contact page, a privacy email or the site&apos;s webmaster. A short, polite and specific message works best: the exact page address, what you want removed (the whole page, or just your name, number or photo) and, in a sentence, why. Ask them to confirm when it is done. If you hear nothing after a couple of weeks, you can often find the company that hosts the site and write to them instead, especially if the page breaks their rules.</p>
            </div>
            <div>
              <H3>Delete the accounts you control</H3>
              <p className="mt-1.5">Old profiles are the easiest wins, because you don&apos;t need anyone&apos;s permission. Sign in, using “forgot password” with your old email if you have to, and delete the account or set it to private. On some sites your posts stay up after the account is gone, so delete the posts you mind first.</p>
            </div>
            <div>
              <H3>Edit or remove old posts</H3>
              <p className="mt-1.5">Blog posts, forum replies, reviews and photos you posted yourself can usually be edited or deleted. Once a page has changed, use Google&apos;s outdated-content tool so the old snippet doesn&apos;t linger.</p>
            </div>
          </div>
        </Part>

        <Part title="Opt out of people-search sites">
          <p>People-search and data-broker sites are often what shows up when someone searches a name with a city. They compile names, age ranges, past addresses and relatives and publish them for anyone to look up. Most are based in the US, and most list people who never signed up for anything.</p>
          <p>Each site has its own opt-out page, and the steps differ: some want the address of your listing, some send a confirmation email, a few ask for a phone call or a form with your details so they can match the record. Opt-outs can take days or weeks to go through. Many sites have several listings per person, and some share data with sister sites, so one opt-out rarely covers everything.</p>
          <p>Listings can also reappear when a site refreshes its data. Note which sites you opted out of and when, and search yourself again every few months.</p>
          <p>
            For the opt-out page and steps on Spokeo, Whitepages, BeenVerified and other major sites, see{' '}
            <Link href="/delete-data-brokers" className="link">how to remove yourself from data brokers</Link>.
          </p>
        </Part>

        <Part title="What not to expect">
          <p>Nobody can guarantee that your information will disappear from Google, or from the internet. Not Google, not a removal service, and not us. Google can decline a request; a site owner can ignore you; a broker can list you again next month. What you can do is make yourself much harder to find, one page at a time.</p>
          <p>It is also worth being realistic about effort. A handful of results is an evening&apos;s work. A long trail of old accounts and broker listings is a project, and it goes much faster when you know where everything is before you start. If you are thinking of paying a service to send the broker opt-outs for you, see{' '}
            <Link href="/incogni-vs-deleteme" className="link">Incogni vs DeleteMe, compared</Link>.</p>
        </Part>

        <Part title={`Where ${BRAND} fits in`}>
          <p>{BRAND} finds what is out there; it does not remove anything for you. Type your email at the top of this page and the free 30-second scan does a first pass. It reads only public pages and never logs in to your accounts. In that time it:</p>
          <ul className="list-disc space-y-2 pl-5 marker:text-mute">
            <li>looks up accounts tied to your email address and the username in it on GitHub, WordPress.com and Stack Overflow</li>
            <li>runs a handful of web searches for your address, your username and the name it spells out, across social networks, sites where old accounts tend to linger and news mentions</li>
            <li>checks your address against the XposedOrNot breach index</li>
            <li>looks for a public Gravatar photo linked to your address</li>
            <li>searches well-known people-search sites for listings under the name your address spells out</li>
          </ul>
          <p>Unlocking the full report runs a deep scan: saved copies on the Wayback Machine, and a deeper pass over forums, pastes, image hosts, people-search sites and news. If a source can&apos;t be reached, it is shown as not checked rather than clean.</p>
          <p>For each finding, the full report gives you the next step: the opt-out link and steps for people-search sites, where to delete or lock an old account, Google&apos;s Results about you or outdated-content tool where they apply, and what to change after a breach. For sites that take opt-outs by email, it opens a ready-written request in your own mail app. You send every request yourself, and it can&apos;t promise any site or Google will say yes.</p>
        </Part>

        <section className="hairline-t mt-16 grid gap-x-14 gap-y-6 pt-10 md:mt-24 md:pt-14 lg:grid-cols-[1fr_1.45fr]">
          <h2 className="section-title max-w-[16ch]">Start with what is there</h2>
          <div className="min-w-0">
            <p className="max-w-[52ch] text-[16px] leading-[1.7] text-silver md:text-[17px]">You can&apos;t remove what you haven&apos;t found. It takes an email address and about 30 seconds to see where to begin.</p>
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
