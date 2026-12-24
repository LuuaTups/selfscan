import type { Metadata } from 'next';
import Link from 'next/link';
import { HeroForm } from '../HeroForm';
import { Footer } from '@/components/Footer';
import { HeroStage } from '@/components/HeroStage';
import { Faq } from '@/components/Faq';
import { TrackView } from '@/components/ui';
import { BRAND, DATA_RETENTION_DAYS } from '@/lib/config';

// SEO landing page for "check your digital footprint" searches: the email box above the fold, then a practical how-to.
// What it says about the 30-second scan must match lib/search/web.ts (free pass) and lib/scanjob.ts → deepScan (after unlocking).
// No prices on this page.
const TITLE = 'Check Your Digital Footprint: What the Internet Knows About You';
const DESCRIPTION =
  'How to check your digital footprint: search yourself, your email and old usernames, breaches and people-search sites. Or run the free 30-second scan.';
const IMAGE = { url: '/og.png', width: 1200, height: 630, alt: TITLE };

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/check-digital-footprint' },
  // A page's openGraph replaces the layout's whole object, so the shared parts are repeated here.
  openGraph: { type: 'article', url: '/check-digital-footprint', title: TITLE, description: DESCRIPTION, images: [IMAGE] },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION, images: [IMAGE] },
};

const FINDS: [string, string][] = [
  ['Old profiles and usernames', 'The handle you picked at fifteen tends to follow you. Forum accounts, photo sites and blogs made with it are often still up, and the username in your email address is the thread that ties them together.'],
  ['Data breaches', 'When a site you signed up for is hacked, your email address, and sometimes a password, ends up in leaked lists. You usually never hear about it.'],
  ['People-search listings', 'Data brokers and people-search sites compile names, age ranges, past addresses and relatives from public records and other sources, and publish them for anyone to look up. Most are US-based, and most list people who never signed up for anything.'],
  ['Archived pages and old posts', 'Deleting a page does not delete the copies. Archives and caches keep snapshots of old bios, personal sites and profiles, sometimes for years.'],
  ['Old photos and avatars', 'A profile picture you uploaded once can be tied to your email address and shown wherever you comment, long after you forgot it existed.'],
];

const STEPS: [string, React.ReactNode][] = [
  [
    'Search your name in a private window',
    <>Open a private or incognito window so your own history and logged-in accounts don&apos;t shape the results. Search your full name in quotes, then again with your city, your employer or your school: <span className="font-mono text-[15px] text-ink">&quot;Jane Doe&quot; Tallinn</span>. Look past page one, and check the image results too.</>,
  ],
  [
    'Search your email address and old usernames',
    <>Search each email address you have used, in quotes, and every username you can remember. Old usernames are often more revealing than your name, because nobody else has them. Try the sites you used years ago directly, as profile addresses like <span className="font-mono text-[15px] text-ink">site.com/username</span> often still work.</>,
  ],
  [
    'Check a breach database',
    <>Have I Been Pwned is a free service that tells you whether an email address appears in known data breaches, and which ones. It lists what kind of data each breach exposed, such as passwords or phone numbers. Check every address you have used, not just your current one.</>,
  ],
  [
    'Look yourself up on people-search sites',
    <>Search your name on the big people-search sites, such as Spokeo, Whitepages, Radaris and TruePeopleSearch. If you live outside the US you may find nothing, which is good news. If you are listed, note the page address: you need it to opt out. Here is <Link href="/remove-from-spokeo" className="link">how to remove yourself from Spokeo</Link>.</>,
  ],
  [
    'Check the Wayback Machine yourself',
    <>The Internet Archive&apos;s Wayback Machine saves copies of public web pages. Paste in the address of an old blog, a personal site or a profile page you once had, and you can browse the saved versions by date.</>,
  ],
];

const FAQ: [string, string][] = [
  ['How do I check my digital footprint for free?', 'Search your name in quotes in a private window, search your email addresses and old usernames, check your address on a breach database such as Have I Been Pwned, look yourself up on people-search sites and check old pages on the Wayback Machine. Or type your email into the free 30-second scan at the top of this page to cover the first pass in one go.'],
  ['What does the 30-second scan actually check?', 'Accounts tied to your email and username on GitHub, WordPress.com and Stack Overflow, a handful of web searches across social and old-account sites, a breach index lookup for your address, a Gravatar photo linked to it, and people-search sites for the name your address spells out. Archived copies, older forums and pastes, image hosts and a deeper pass over people-search sites and news are part of the deep scan, which runs only after you unlock the full report.'],
  ['Is the scan free?', 'The 30-second scan is free, with no card and no password. You see your Exposure Score and the first findings. The full report, with the deep scan and the opt-out steps, is paid.'],
  [`Can ${BRAND} remove my information?`, 'No, and nobody can promise to remove everything. For each finding, the full report gives you the opt-out page or privacy contact and the steps to follow. You send the requests yourself.'],
  ['Can I check someone else’s digital footprint?', 'No. You may only scan an email address that is yours. Looking up, monitoring or screening other people is against our terms.'],
  ['What happens to my search?', `It stays private and free scans are deleted after ${DATA_RETENTION_DAYS} days. You can delete it any time from your account page.`],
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

export default function Page() {
  return (
    <>
      <TrackView screen="seo_digital_footprint" />
      <HeroStage
        title="Check your digital footprint."
        sub="Type your email and see what a stranger could find: old accounts, breaches, photos and people-search listings."
        form={<HeroForm hook={null} refCode={null} />}
      />

      <article>
        <Part title="What a digital footprint actually is">
          <p>Your digital footprint is everything about you that can be found online. Some of it you left on purpose: posts, profiles, reviews, the photo on your work page. That is your active footprint.</p>
          <p>The rest was left for you. Sites record that you signed up, data brokers file what public records say about you, archives save pages you later deleted, and breaches leak the lists your email address sits on. That passive footprint is the part people rarely see, and usually the part that surprises them.</p>
          <p>Checking it is less about panic and more about knowing. If a recruiter, a date or a stranger types your name or email into a search box, what do they get? The only way to know is to look the way they would.</p>
        </Part>

        <Part title="What turns up when you look">
          <div className="space-y-6">
            {FINDS.map(([name, line]) => (
              <div key={name}>
                <h3 className="font-display text-[24px] leading-tight text-ink md:text-[28px]">{name}</h3>
                <p className="mt-1.5">{line}</p>
              </div>
            ))}
          </div>
        </Part>

        <Part title="How to check your digital footprint by hand">
          <p>You can do all of this yourself in an afternoon. Keep a note of what you find as you go: you will want the links later.</p>
          <ol className="space-y-7">
            {STEPS.map(([name, body], i) => (
              <li key={name} className="grid grid-cols-[2rem_1fr] gap-x-3">
                <span className="num pt-1.5 text-[15px] text-mute" aria-hidden>{String(i + 1).padStart(2, '0')}</span>
                <div className="min-w-0">
                  <h3 className="font-display text-[24px] leading-tight text-ink md:text-[28px]">{name}</h3>
                  <p className="mt-1.5">{body}</p>
                </div>
              </li>
            ))}
          </ol>
          <p>Doing it by hand is thorough but slow, and easy to give up halfway. The hardest part is knowing which usernames and old sites to try.</p>
        </Part>

        <Part title="Or let the scan do the first pass">
          <p>Type your email at the top of this page and the free 30-second scan does the first round for you. It reads only public pages and never logs in to your accounts. In that time it:</p>
          <ul className="list-disc space-y-2 pl-5 marker:text-mute">
            <li>looks up accounts tied to your email address and the username in it on GitHub, WordPress.com and Stack Overflow</li>
            <li>runs a handful of web searches for your address, your username and the name it spells out, across social networks and sites where old accounts tend to linger</li>
            <li>checks your address against the XposedOrNot breach index</li>
            <li>looks for a public Gravatar photo linked to your address</li>
            <li>searches well-known people-search sites for listings under the name your address spells out</li>
          </ul>
          <p>
            It is a first pass, not the whole picture. Saved copies on the Wayback Machine, older forums and pastes, image hosts and a deeper pass over people-search sites and news are part of the deep scan, which runs only after you unlock the full report. If a source can&apos;t be reached during the scan, it is shown as not checked rather than clean. For the bigger question behind all this, see{' '}
            <Link href="/what-does-the-internet-know-about-me" className="link">what the internet knows about you</Link>.
          </p>
        </Part>

        <Part title="What to do with what you find">
          <p><b className="font-semibold text-ink">Opt out of people-search sites.</b> Each site has its own opt-out page, and many have several listings per person. Listings can come back, so check again in a few months. The full report gives you the opt-out link and steps for every listing it finds; you send the requests yourself. To do it by hand, follow this guide to{' '}
            <Link href="/delete-data-brokers" className="link">removing yourself from data brokers</Link>.</p>
          <p><b className="font-semibold text-ink">Delete or lock old accounts.</b> Log in to the ones you can still reach, remove what you don&apos;t want public, and close them. If you can&apos;t get in, most sites have a support form for account deletion.</p>
          <p><b className="font-semibold text-ink">Change reused passwords.</b> If your address is in a breach, change the password on that site and anywhere else you used the same one. A password manager and two-factor sign-in make the next leak much less painful.</p>
          <p><b className="font-semibold text-ink">Ask search engines for help.</b> Google lets you request removal of results that show personal contact details such as your phone number or home address. Removing a result from search doesn&apos;t delete the page itself, so ask the site too. Here is a step-by-step guide to{' '}
            <Link href="/remove-personal-info-from-google" className="link">removing your personal info from Google</Link>.</p>
        </Part>

        <section className="hairline-t mt-16 grid gap-x-14 gap-y-6 pt-10 md:mt-24 md:pt-14 lg:grid-cols-[1fr_1.45fr]">
          <h2 className="section-title max-w-[16ch]">Curious what yours looks like?</h2>
          <div className="min-w-0">
            <p className="max-w-[52ch] text-[16px] leading-[1.7] text-silver md:text-[17px]">It takes an email address and about 30 seconds. The worst case is you learn something you would rather know now than later.</p>
            <a href="#email" className="btn-primary mt-7 sm:max-w-[320px]">Check my footprint</a>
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
