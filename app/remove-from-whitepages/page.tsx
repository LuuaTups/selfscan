import type { Metadata } from 'next';
import Link from 'next/link';
import { HeroForm } from '../HeroForm';
import { Footer } from '@/components/Footer';
import { HeroStage } from '@/components/HeroStage';
import { Faq } from '@/components/Faq';
import { TrackView } from '@/components/ui';
import { BRAND } from '@/lib/config';

// SEO landing page for "how to remove yourself from whitepages" / "whitepages opt out" searches: the email box above the fold,
// then the five-step opt-out. The step titles, on-screen texts, error messages, the phone-call verification and the
// "up to 24 hours" note were read from whitepages.com/suppression-requests and its own script bundle on 24 December 2026
// (/workspace/seo32/facts.md, section 1). Keep to them: Whitepages' steps don't mention a price, so this page doesn't call
// the opt-out free, and it lists no data types. What it says about Mirror must match app/delete-data-brokers/page.tsx:
// Mirror never removes anything itself. No prices.
const TITLE = 'How to Remove Yourself From Whitepages: 5-Step Opt-Out (2026)';
const DESCRIPTION =
  'Whitepages opt-out in 5 steps: paste your listing URL, confirm it is you, pick a reason, then verify with an automated phone call and the code on screen.';
const IMAGE = { url: '/og.png', width: 1200, height: 630, alt: TITLE };

const OPT_OUT = 'https://www.whitepages.com/suppression-requests';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/remove-from-whitepages' },
  // A page's openGraph replaces the layout's whole object, so the shared parts are repeated here.
  openGraph: { type: 'article', url: '/remove-from-whitepages', title: TITLE, description: DESCRIPTION, images: [IMAGE] },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION, images: [IMAGE] },
};

const ext = { target: '_blank', rel: 'noopener noreferrer', className: 'link' } as const;
const q = 'text-ink';

/** [step title as Whitepages shows it, what to do]. */
const STEPS: [string, React.ReactNode][] = [
  [
    'Opt-out of Whitepages: paste your profile URL',
    <>The first screen says you can opt out and have your listing removed from the Whitepages website, and asks you to <span className={q}>“Copy and paste the URL of your profile”</span>. Paste the full address of your listing page into that field. If Whitepages can&apos;t match it, you&apos;ll see a message that it is <span className={q}>“not able to locate the listing associated with the URL provided”</span>. That nearly always means you copied a search results page instead of the page with your contact information. Go back, open your listing itself and copy that URL.</>,
  ],
  [
    'Is this the person you want to remove?',
    <>Whitepages shows the listing it found. Read it carefully and confirm only if it is you. If it shows someone else, choose <span className={q}>“This is the wrong person. Take me back.”</span> and paste the right URL. Confirming the wrong listing removes a stranger and leaves yours online.</>,
  ],
  [
    'Please tell us why you’d like your information removed',
    <>Pick a reason from the <span className={q}>“Select a reason”</span> list. There is also a <span className={q}>“Leave a comment (optional)”</span> box; you can leave it empty.</>,
  ],
  [
    'Verify your identity with a phone call',
    <>Enter a phone number you can answer right now. Whitepages says you will <span className={q}>“receive a call from a friendly Whitepages robot and be asked to supply a verification code”</span>, and that it won&apos;t use the number for any other purpose. Tick the box that affirms you are the person associated with that number and want your information removed, then click <span className={q}>Call now to verify</span>.</>,
  ],
  [
    'Your verification code',
    <>The last screen shows your verification code and says <span className={q}>“Now calling …”</span>. Keep this screen open, answer the automated call and give the code when the robot asks for it. The code appears on your screen, not in a text message or email, so keep the browser tab open until the call is over: the robot asks you for that code to verify the request.</>,
  ],
];

const FAQ: [string, string][] = [
  ['Is the Whitepages opt-out free?', 'None of the five steps on whitepages.com/suppression-requests asks for a payment. You paste your listing URL, confirm the listing, pick a reason and verify by phone. You do not need to buy anything from Whitepages to send the request.'],
  ['Why does Whitepages call me?', 'The fourth step verifies your identity with an automated phone call. Whitepages says a “friendly Whitepages robot” calls the number you enter and asks for the verification code shown on your screen.'],
  ['How long until my Whitepages listing is gone?', 'Once the request is accepted, Whitepages says it may take up to 24 hours for this to reflect on the Whitepages website.'],
  ['What if the Whitepages call never comes?', 'On the code screen, choose “I didn’t receive a call. Please call again.” If you typed the number wrong, choose “This is the wrong number. Take me back.” and correct it. Whitepages says your confirmation code is still valid while it waits, so try the call again rather than starting over.'],
  ['Do I need a Whitepages account to opt out?', 'The five opt-out steps ask for your listing URL, a reason and a phone number for the verification call. None of them asks you to sign in.'],
  ['Will opting out of Whitepages remove me from other sites?', `No. The request covers your listing on the Whitepages website. Other people-search sites have their own opt-outs. ${BRAND} can show you where else you are listed, but it does not remove anything or contact any site for you; you send every request yourself.`],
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
      <TrackView screen="seo_remove_from_whitepages" />
      <HeroStage
        title="Remove yourself from Whitepages."
        sub="Five steps, confirmed by an automated phone call. Then see which other sites list you: type your email for the free 30-second scan. No card."
        form={
          <div className="min-w-0">
            <HeroForm hook={null} refCode="seo-whitepages" />
            <p className="mt-3 max-w-[52ch] text-pretty text-[14px] leading-snug text-mute">After the scan you get a privacy score you can share. It shows only the score and counts, never your email.</p>
          </div>
        }
      />

      <article>
        <Part title="The short answer">
          <p>
            Go to <a href={OPT_OUT} {...ext}>whitepages.com/suppression-requests</a>, paste the URL of your Whitepages listing, confirm it is you, choose a reason, and enter a phone number. An automated call asks for the code shown on your screen. Once the request is accepted, Whitepages says it may take up to 24 hours for the listing to come off its website.
          </p>
          <p>Below: each screen, what the call and the code are for, and what to do when the call doesn&apos;t come.</p>
        </Part>

        <Part title="What Whitepages shows about you">
          <p>Whitepages is a people-search site: anyone can type in a name and open a listing for a person. The opt-out is about that listing, the page on the Whitepages website that carries your contact information.</p>
          <p>You didn&apos;t have to sign up for anything to have one. The opt-out works from that page&apos;s URL, so the first job is finding it.</p>
        </Part>

        <Part title="Before you start: copy your listing URL">
          <p>The opt-out begins with a URL, not a name. Whitepages asks you to <span className={q}>“Copy and paste the URL of your profile”</span>, and if it can&apos;t match what you paste, it asks you to make sure you are copying <span className={q}>“the URL of the page that contains your contact information”</span>.</p>
          <ul className="list-disc space-y-2 pl-5 marker:text-mute">
            <li><b className="font-semibold text-ink">Search yourself in a private window.</b> Your own history and sign-ins then don&apos;t shape what you see.</li>
            <li><b className="font-semibold text-ink">Open the listing itself.</b> Click through from the results to the page with your details. That page&apos;s address is the one to copy, not the results page.</li>
            <li><b className="font-semibold text-ink">Copy the whole address.</b> Select everything in the address bar so no part of it is cut off.</li>
          </ul>
        </Part>

        <Part title="The 5 steps, screen by screen">
          <p>
            Open <a href={OPT_OUT} {...ext}>whitepages.com/suppression-requests</a> with your listing URL copied and your phone in reach. Each heading below is the title Whitepages gives that screen.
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
          <p>When it works, Whitepages confirms: <span className={q}>“Your request to opt out has been accepted.”</span> If the screens look different when you visit, follow the current instructions on the page.</p>
        </Part>

        <Part title="How long it takes">
          <p>The steps themselves take a few minutes. After that, Whitepages says it <span className={q}>“may take up to 24 hours for this to reflect on the Whitepages web site.”</span></p>
          <p>The next day, open the listing URL you submitted in a private window. If the listing is still there, go through the steps again, checking step two (the right person) and step five (the call connecting).</p>
        </Part>

        <Part title="If the opt-out doesn’t work">
          <p>Most failures trace back to one of these:</p>
          <div className="space-y-6">
            <div>
              <H3>The URL isn&apos;t recognised</H3>
              <p className="mt-1.5">You probably pasted a search page. Open your actual listing and copy that address instead.</p>
            </div>
            <div>
              <H3>It shows the wrong person</H3>
              <p className="mt-1.5">Choose <span className={q}>“This is the wrong person. Take me back.”</span> and paste the URL of the listing that is really you.</p>
            </div>
            <div>
              <H3>The call doesn&apos;t come</H3>
              <p className="mt-1.5">Choose <span className={q}>“I didn&apos;t receive a call. Please call again.”</span> If Whitepages hasn&apos;t heard back yet, it says <span className={q}>“Your confirmation code is still valid — please try the call again.”</span> You don&apos;t need to start from step one.</p>
            </div>
            <div>
              <H3>You typed the wrong number</H3>
              <p className="mt-1.5">Choose <span className={q}>“This is the wrong number. Take me back.”</span>, correct it, tick the box again and request the call.</p>
            </div>
            <div>
              <H3>The page says it is down</H3>
              <p className="mt-1.5">Sometimes you&apos;ll see <span className={q}>“Opt-out is temporarily unavailable for scheduled maintenance.”</span> Come back later.</p>
            </div>
          </div>
        </Part>

        <Part title="The gotcha: you need a phone that takes robot calls">
          <p>Unlike opt-outs that confirm by email, Whitepages verifies by voice. You need a phone that can receive an automated call, and you need to be able to give the code shown on the screen when the call asks for it.</p>
          <p>If your phone silences unknown callers or screens calls, turn that off for a few minutes, and keep the code screen in front of you while you answer.</p>
        </Part>

        <section className="hairline-t mt-16 grid gap-x-14 gap-y-6 pt-10 md:mt-24 md:pt-14 lg:grid-cols-[1fr_1.45fr]">
          <h2 className="section-title max-w-[16ch]">You’re probably on other sites too</h2>
          <div className="min-w-0 max-w-[62ch] space-y-5 text-pretty text-[16px] leading-[1.7] text-silver md:text-[17px]">
            <p>Other people-search sites keep their own listings, each with its own opt-out. The hard part is knowing which ones to check.</p>
            <p>{BRAND} is a scan, not a removal service. The free 30-second scan needs only your email and no card, and shows what is publicly out there about you, including listings on well-known people-search sites under the name your address spells out. The full report gives you the opt-out link and steps for each people-search listing it finds. It does not remove anything or contact any site for you; you send every request yourself.</p>
            <p>
              Doing it by hand? Next up: <Link href="/remove-from-spokeo" className="link">remove yourself from Spokeo</Link>, <Link href="/remove-from-beenverified" className="link">BeenVerified</Link>, <Link href="/remove-from-fastpeoplesearch" className="link">FastPeopleSearch</Link>, <Link href="/remove-from-radaris" className="link">Radaris</Link> and <Link href="/remove-from-mylife" className="link">MyLife</Link>, or the full <Link href="/delete-data-brokers" className="link">data broker opt-out guide</Link>. For everything else, see how to <Link href="/check-digital-footprint" className="link">check your digital footprint</Link>.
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
