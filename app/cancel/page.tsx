import Link from 'next/link';
import { Footer } from '@/components/Footer';
import { CancelRequestForm } from '@/components/CancelRequestForm';
import { getUser } from '@/lib/session';

export const metadata = { title: 'Cancel subscription' };

// Public: works signed out. Sends a cancellation request; the subscription is cancelled by hand within 2 business days.
export default async function Cancel() {
  const user = await getUser().catch(() => null);
  return (
    <>
      <div className="mx-auto max-w-[680px] pt-8 md:pt-14">
        <Link href="/" className="py-2 text-sm text-mute hover:text-ink">← Home</Link>
        <h1 className="display mt-5 text-[46px] sm:text-[64px]">Cancel subscription</h1>
        <p className="mt-3 max-w-[54ch] text-[16px] leading-relaxed text-mute">
          Enter the email you subscribed with and send the request. Your subscription is cancelled within 2 business days, and there are no further charges after that.
        </p>
        <CancelRequestForm source="/cancel" defaultEmail={user?.email ?? null} className="mt-8" />
        <p className="mt-6 text-sm text-mute">
          Signed in? Your plan and renewal date are on your <Link href="/account" className="link">account page</Link>.
        </p>
      </div>
      <Footer />
    </>
  );
}
