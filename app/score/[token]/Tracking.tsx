'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { track } from '@/components/track';

/** Public share page view. Carries no scan id and no token: nothing that leads back to the person. */
export function TrackLanding() {
  useEffect(() => {
    track('share_landing_view', {});
  }, []);
  return null;
}

export function ShareCta({ className = '' }: { className?: string }) {
  return (
    <Link href="/?ref=share" onClick={() => track('cta_tap', { cta: 'share_cta' })} className={className}>
      Check your own footprint
    </Link>
  );
}
