import Link from 'next/link';
import { BRAND, COMPANY, SUPPORT_EMAIL } from '@/lib/config';
import { PrivacyChoices } from './Ads';

/** The compact "More guides" list: one opt-out guide per people-search site, labelled by the site's name. */
const MORE_GUIDES: [string, string][] = [
  ['/remove-from-whitepages', 'Whitepages'],
  ['/remove-from-beenverified', 'BeenVerified'],
  ['/remove-from-fastpeoplesearch', 'FastPeopleSearch'],
  ['/remove-from-radaris', 'Radaris'],
  ['/remove-from-mylife', 'MyLife'],
];

/** `billing={false}` leaves out the pricing and subscription lines, on pages that never mention a price. */
export function Footer({ billing = true }: { billing?: boolean } = {}) {
  return (
    <footer className="mt-20 border-t border-line pb-10 pt-8 text-[13px] leading-relaxed text-mute md:mt-28">
      <div className="grid gap-8 md:grid-cols-[1.7fr_1fr]">
        <div className="max-w-[640px] space-y-2.5">
          <p className="font-display text-[25px] leading-none text-ink">{BRAND}</p>
          <p>
            {BRAND} shows publicly available information about <b className="font-semibold text-silver">you</b>. Only scan an email address that is yours. It is not a consumer reporting agency and
            must not be used for employment, tenant screening, credit or insurance decisions.
          </p>
          {billing && <p>Prices in USD. Subscriptions renew until cancelled; cancel anytime by request on your account page.</p>}
          <p>
            {BRAND} is a service of {COMPANY.name}
            {COMPANY.regCode ? ` (reg. ${COMPANY.regCode})` : ''}, {COMPANY.location} · <a href={`mailto:${SUPPORT_EMAIL}`} className="link">{SUPPORT_EMAIL}</a>
          </p>
        </div>
        <nav className="grid grid-cols-2 content-start gap-x-6 gap-y-1 md:justify-self-end" aria-label="Footer">
          <Link href="/privacy" className="py-1.5 hover:text-ink">Privacy policy</Link>
          <Link href="/terms" className="py-1.5 hover:text-ink">Terms</Link>
          <Link href="/account" className="py-1.5 hover:text-ink">Your account</Link>
          <Link href="/account" className="py-1.5 hover:text-ink">Delete my data</Link>
          {billing && <Link href="/cancel" className="py-1.5 hover:text-ink">Cancel subscription</Link>}
          <Link href="/check-digital-footprint" className="col-span-2 py-1.5 hover:text-ink">Check your digital footprint</Link>
          <Link href="/remove-personal-info-from-google" className="col-span-2 flex min-h-11 items-center hover:text-ink">Remove your info from Google</Link>
          <Link href="/delete-data-brokers" className="col-span-2 flex min-h-11 items-center hover:text-ink">Remove yourself from data brokers</Link>
          <Link href="/remove-from-spokeo" className="col-span-2 flex min-h-11 items-center hover:text-ink">Remove yourself from Spokeo</Link>
          <Link href="/incogni-vs-deleteme" className="col-span-2 flex min-h-11 items-center hover:text-ink">Incogni vs DeleteMe, compared</Link>
          <div className="col-span-2 pt-2">
            <p className="py-1.5 text-mute">More guides</p>
            <ul className="flex flex-wrap gap-x-4">
              {MORE_GUIDES.map(([href, label]) => (
                <li key={href}><Link href={href} className="flex min-h-11 items-center hover:text-ink">{label}</Link></li>
              ))}
            </ul>
          </div>
          <span className="col-span-2 py-1.5"><PrivacyChoices /></span>
        </nav>
      </div>
    </footer>
  );
}
