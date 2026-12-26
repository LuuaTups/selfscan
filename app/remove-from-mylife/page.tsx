import type { Metadata } from 'next';
import Link from 'next/link';
import { HeroForm } from '../HeroForm';
import { Footer } from '@/components/Footer';
import { HeroStage } from '@/components/HeroStage';
import { Faq } from '@/components/Faq';
import { TrackView } from '@/components/ui';
import { BRAND } from '@/lib/config';

// SEO landing page for "mylife opt out" searches: the email box above the fold, then the deletion form field by field.
// The form title, intro, fields, the birth-year line, the confirmation email, the email and mail routes and the 15-business-day
// line (California opt-out section only) are from the official form embedded on mylife.com/privacyrequest, loaded live on
// 24 December 2026 (/workspace/seo32/facts.md, section 5). Keep to them: the facts say nothing about authorized agents, so this
// page doesn't either. Mirror never removes anything itself. No prices.
const TITLE = 'MyLife Opt-Out: How to Delete Your MyLife Profile (2026)';
const DESCRIPTION =
  'MyLife opt-out, field by field: state, name, address, email, birth year and your profile URL. Why it asks for your birth year, and the email and mail routes.';
const IMAGE = { url: '/og.png', width: 1200, height: 630, alt: TITLE };

const OPT_OUT = 'https://www.mylife.com/privacyrequest';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/remove-from-mylife' },
  // A page's openGraph replaces the layout's whole object, so the shared parts are repeated here.
  openGraph: { type: 'article', url: '/remove-from-mylife', title: TITLE, description: DESCRIPTION, images: [IMAGE] },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION, images: [IMAGE] },
};

const ext = { target: '_blank', rel: 'noopener noreferrer', className: 'link' } as const;
const q = 'text-ink';

/** [field label, required? (null: the form doesn't mark it), what to enter]. */
const FIELDS: [string, boolean | null, React.ReactNode][] = [
  ['State', true, <>Pick your state from the list. MyLife names residents of several states with opt-out and deletion rights, and says it offers these options to residents of other states as well, at its discretion.</>],
  ['Name', true, <>Your first and last name, as they appear on your profile.</>],
  ['Location', true, <>Street address, city, state and ZIP code. Use the address your profile shows if it differs from where you live now, so the form matches the record.</>],
  ['Email', true, <>An address you can open. The form checks it with an email validator, and MyLife sends the confirmation here when the deletion is complete.</>],
  ['Birth Year', true, <>Four digits, YYYY. The form explains: <span className={q}>“Your birth year helps us locate your correct profile.”</span></>],
  ['Middle Initial', false, <>Add it if your profile shows one.</>],
  ['Maiden Name or Alias Name', false, <>Any other name you have been listed under. It helps when your profile carries an old name.</>],
  ['Profile URL', false, <>The field reads <span className={q}>“Enter the profile URL for your profile listing”</span>, with a link to <span className={q}>“Find your profile listing on MyLife.com”</span>. Paste the address you copied.</>],
  ['CAPTCHA', null, <><span className={q}>“Please verify that you are human”</span>, then submit.</>],
];

const FAQ: [string, string][] = [
  ['Where is the MyLife opt-out form?', 'On mylife.com/privacyrequest. The page embeds MyLife’s official form, titled “Deletion and Opt Out of Sale of Personal Information”. Submit it to request opt-out and deletion from MyLife.com.'],
  ['What information does the MyLife form ask for?', 'Required: your state, first and last name, street address, city, state and ZIP, email address and birth year. Optional: middle initial, maiden or alias name, and the URL of your profile listing. A CAPTCHA comes last.'],
  ['Why does MyLife want my birth year?', 'The form says your birth year helps MyLife locate your correct profile. MyLife explains that the information you give is there to make sure it removes the correct records, particularly when there are multiple profiles under the same or a similar name.'],
  ['How long does the MyLife opt-out take?', 'The form says requests are processed within the legally required time frames, and you get a confirmation email when the deletion is complete. For California opt-out requests sent by email or mail, MyLife says it will process the request within 15 business days.'],
  ['Will it also delete my MyLife account?', 'Yes, if it uses the same email. MyLife says it will unsubscribe the email address you enter and delete any accounts you may have registered using that email.'],
  [`Does ${BRAND} delete my MyLife profile?`, `No. ${BRAND} shows what is publicly out there about you, and the full report gives you the opt-out link and steps for each people-search listing it finds. It does not remove anything or contact MyLife or any other site for you.`],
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
      <TrackView screen="seo_remove_from_mylife" />
      <HeroStage
        title="Remove yourself from MyLife."
        sub="One form deletes your matching profiles and confirms by email. Then type your email for the free 30-second scan of the other sites. No card."
        form={
          <div className="min-w-0">
            <HeroForm hook={null} refCode="seo-mylife" />
            <p className="mt-3 max-w-[52ch] text-pretty text-[14px] leading-snug text-mute">After the scan you get a privacy score you can share. It shows only the score and counts, never your email.</p>
          </div>
        }
      />

      <article>
        <Part title="One form, every matching profile">
          <p>
            MyLife handles removal through a single form on <a href={OPT_OUT} {...ext}>mylife.com/privacyrequest</a>, titled <span className={q}>“Deletion and Opt Out of Sale of Personal Information”</span>. It does two things at once: it opts you out of the sale of your personal information and asks MyLife to delete your profile.
          </p>
          <p>The scope is broader than many people-search opt-outs, which go one listing at a time. MyLife says: <span className={q}>“Any profile listing published on our website that matches your information, will be permanently removed.”</span> The catch is in the word <i>matches</i>. The more accurately you fill in the form, the better MyLife can find every profile that is you.</p>
        </Part>

        <Part title="Find your MyLife profile and copy its URL">
          <p>The profile URL field is optional, but it is the most precise thing you can give. The form even links to <span className={q}>“Find your profile listing on MyLife.com”</span> next to it.</p>
          <ul className="list-disc space-y-2 pl-5 marker:text-mute">
            <li><b className="font-semibold text-ink">Search your name on MyLife.com</b>, ideally in a private window.</li>
            <li><b className="font-semibold text-ink">Open the profile that is you</b> and check it against your own details.</li>
            <li><b className="font-semibold text-ink">Copy the URL</b> from the address bar of the profile itself.</li>
            <li><b className="font-semibold text-ink">Note what it shows:</b> the spelling of your name, the city and any old surname. You will want the form to match.</li>
          </ul>
        </Part>

        <Part title="Fill in the form, field by field">
          <p>These are the fields on the official form, in order. Each one is marked required or optional, as the form marks it.</p>
          <ol className="space-y-6">
            {FIELDS.map(([name, required, body], i) => (
              <li key={name} className="grid grid-cols-[2rem_1fr] gap-x-3">
                <span className="num pt-1.5 text-[15px] text-mute" aria-hidden>{String(i + 1).padStart(2, '0')}</span>
                <div className="min-w-0">
                  <H3>{name}</H3>
                  <p className="mt-1 text-[14px] uppercase tracking-wide text-mute">{required === null ? 'Last step' : required ? 'Required' : 'Optional'}</p>
                  <p className="mt-1.5">{body}</p>
                </div>
              </li>
            ))}
          </ol>
          <p>If the form looks different when you visit, follow what it currently asks for.</p>
        </Part>

        <Part title="Why MyLife asks for your birth year">
          <p>Handing over a birth year to get your data deleted can feel backwards. MyLife&apos;s reason is matching, not collection: <span className={q}>“Your birth year helps us locate your correct profile.”</span></p>
          <p>The form&apos;s intro explains the wider point. The information you give is <span className={q}>“to make sure MyLife removes the correct record(s), particularly if there are multiple profiles or records under the same name or a similar name.”</span> If you share a common name, the birth year is what separates your profile from a stranger&apos;s, and stops the wrong one being deleted while yours stays up.</p>
          <p>The optional fields work the same way. A middle initial, a maiden name or the profile URL each narrow the match further.</p>
        </Part>

        <Part title="What happens after you submit">
          <div className="space-y-6">
            <div>
              <H3>Your profiles come down</H3>
              <p className="mt-1.5">Profile listings on MyLife that match your information are permanently removed. MyLife says requests are processed <span className={q}>“within the legally required time frames.”</span></p>
            </div>
            <div>
              <H3>You get a confirmation</H3>
              <p className="mt-1.5">The email you entered receives a confirmation when the deletion is complete. Keep it with the date.</p>
            </div>
            <div>
              <H3>Your email is unsubscribed</H3>
              <p className="mt-1.5">MyLife says it will also <span className={q}>“unsubscribe”</span> that email and delete any accounts you may have registered with it. If you have a MyLife account you want to keep, use a different address on the form.</p>
            </div>
          </div>
          <p>Once the confirmation arrives, search your name on MyLife again, including any other names you have been listed under.</p>
        </Part>

        <Part title="Other ways to send the request">
          <p>The form is the quickest route. MyLife also lists others:</p>
          <ul className="list-disc space-y-2 pl-5 marker:text-mute">
            <li><b className="font-semibold text-ink">Email, for California opt-out requests:</b> <a href="mailto:privacy@MyLife.com" className="link break-all">privacy@MyLife.com</a>.</li>
            <li><b className="font-semibold text-ink">Mail, for California opt-out requests:</b> MyLife.com, Inc., Attn: Privacy, 907 Westwood Blvd. (#359), Los Angeles, CA 90024-2905.</li>
            <li><b className="font-semibold text-ink">Help with the form:</b> MyLife Customer Care at <a href="mailto:membersupport@mylife.com" className="link break-all">membersupport@mylife.com</a>.</li>
          </ul>
          <p>For California opt-out requests, MyLife says: <span className={q}>“Once we receive your request, we will process your request within 15 business days.”</span> If you write, include the same details the form asks for, so your profile can be matched.</p>
        </Part>

        <section className="hairline-t mt-16 grid gap-x-14 gap-y-6 pt-10 md:mt-24 md:pt-14 lg:grid-cols-[1fr_1.45fr]">
          <h2 className="section-title max-w-[16ch]">MyLife is one site of many</h2>
          <div className="min-w-0 max-w-[62ch] space-y-5 text-pretty text-[16px] leading-[1.7] text-silver md:text-[17px]">
            <p>Deleting your MyLife profile covers MyLife. Other people-search sites list people too, each with its own opt-out, and the slow part is working out which ones have you.</p>
            <p>{BRAND} is a scan, not a removal service. The free 30-second scan needs only your email and no card, and shows what is publicly out there about you, including listings on well-known people-search sites under the name your address spells out. The full report gives you the opt-out link and steps for each people-search listing it finds. It does not remove anything or contact any site for you; you send every request yourself.</p>
            <p>
              Next guides: <Link href="/remove-from-radaris" className="link">Radaris</Link>, <Link href="/remove-from-spokeo" className="link">Spokeo</Link>, <Link href="/remove-from-whitepages" className="link">Whitepages</Link>, <Link href="/remove-from-beenverified" className="link">BeenVerified</Link> and <Link href="/remove-from-fastpeoplesearch" className="link">FastPeopleSearch</Link>. Or see every site at once: <Link href="/delete-data-brokers" className="link">how to remove yourself from data brokers</Link>.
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
