'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BRAND } from '@/lib/config';
import { IconLock } from './icons';

/** The mark: a bone-white mirror frame with one crimson scan line (same drawing as app/icon.svg). */
export function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden>
      <path d="M14 50V14l18 20 18-20v36" stroke="#ECEEF2" strokeWidth="6" strokeLinecap="square" strokeLinejoin="miter" />
      <path d="M6 43 58 29" stroke="#EF233C" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}

/** Slim sticky bar: the brand, and a way into the account. No way out of the funnel (scan → results), only a quiet lock. */
export function Header() {
  const path = usePathname() ?? '/';
  const inFunnel = /^\/s\/[^/]+\/(scan|pick|results|pay)/.test(path);
  const brand = (
    <>
      <Mark />
      <span className="font-display text-[25px] leading-none tracking-[-0.01em] text-ink">{BRAND}</span>
    </>
  );
  return (
    <header className="sticky top-0 z-30 w-full border-b border-line bg-bg/85 backdrop-blur-xl">
      <div className="mx-auto flex h-[52px] max-w-[1180px] items-center justify-between px-5 md:px-8">
        {inFunnel ? <span className="flex items-center gap-2.5">{brand}</span> : <Link href="/" className="flex items-center gap-2.5">{brand}</Link>}
        {inFunnel ? (
          <span className="flex items-center gap-1.5 text-[13px] text-mute">
            <IconLock size={13} /> {/\/(results|pay)$/.test(path) ? 'Private dossier' : 'Private to you'}
          </span>
        ) : (
          !path.startsWith('/account') && (
            <Link href="/account" className="-mr-2 px-2 py-2.5 text-[13px] text-mute transition-colors hover:text-ink">
              Account
            </Link>
          )
        )}
      </div>
    </header>
  );
}
