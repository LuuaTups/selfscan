'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Spinner } from '@/components/ui';

/** Shown when the payment went through but the bank/Stripe confirmation is still on its way. Re-checks every 2 s. */
export function Unlocking() {
  const router = useRouter();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setInterval(() => router.refresh(), 2000);
    const s = setTimeout(() => setSlow(true), 45_000);
    return () => {
      clearInterval(t);
      clearTimeout(s);
    };
  }, [router]);
  return (
    <div className="pt-[22dvh] flex flex-col items-center gap-3 text-center">
      <Spinner className="h-7 w-7 text-silver" />
      <h1 className="text-[26px] font-medium tracking-tight">Unlocking your report…</h1>
      <p className="max-w-xs text-[15px] text-mute">
        {slow
          ? 'Your bank is taking longer than usual. You can close this page: your report opens here, or from your account page, as soon as the payment clears.'
          : 'Your payment went through. We\'re running your deep scan, which takes up to a minute.'}
      </p>
    </div>
  );
}
