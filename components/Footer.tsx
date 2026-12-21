import Link from 'next/link';
import { BRAND, COMPANY, SUPPORT_EMAIL } from '@/lib/config';
import { PrivacyChoices } from './Ads';

export function Footer() {
  return (
    <footer className="mt-20 border-t border-line pb-10 pt-8 text-[13px] leading-relaxed text-mute md:mt-28">
      <div className="grid gap-8 md:grid-cols-[1.7fr_1fr]">
        <div className="max-w-[640px] space-y-2.5">
          <p className="text-[13px] font-semibold uppercase tracking-[0.18em] text-silver">{BRAND}</p>
          <p>
            {BRAND} shows publicly available information about <b className="font-semibold text-silver">you</b>. Only scan an email address that is yours. It is not a consumer reporting agency and
            must not be used for employment, tenant screening, credit or insurance decisions.
          </p>
          <p>Prices in USD. Subscriptions renew until cancelled; cancel in 2 clicks or refund yourself on your account page.</p>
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
          <span className="col-span-2 py-1.5"><PrivacyChoices /></span>
        </nav>
      </div>
    </footer>
  );
}
