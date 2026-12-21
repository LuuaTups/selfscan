'use client';

import { useEffect, useRef, useState } from 'react';
import { track } from '@/components/track';
import { REPORT_TTL_HOURS } from '@/lib/expiry';
import { BACK_GUARD, FORM_ID, isPaying, onBackGuard, openCheckout } from '@/lib/unlock';
import { ExpiryCountdown, useTimeLeft } from './ExpiryCountdown';

const SHOWN_KEY = 'mirror_exit_shown';
/** For browsers that block storage: then once per page load. */
let shownHere = false;

function alreadyShown(): boolean {
  if (shownHere) return true;
  try {
    return sessionStorage.getItem(SHOWN_KEY) === '1';
  } catch {
    return false;
  }
}

function markShown() {
  shownHere = true;
  try {
    sessionStorage.setItem(SHOWN_KEY, '1');
  } catch {}
}

/** The payment form is on screen, or a payment is running: they are buying, not leaving. */
function checkoutOpen(): boolean {
  if (isPaying()) return true;
  const r = document.getElementById(FORM_ID)?.getBoundingClientRect();
  return !!r && r.top < window.innerHeight && r.bottom > 0;
}

/**
 * One reminder per session when someone is about to leave: the pointer going out at the top (desktop) or the first Back press (touch).
 * Unlocked reports never get here (page.tsx redirects them). The second Back press always leaves.
 */
export function ExitIntent({ scanId, expiresAt }: { scanId: string; expiresAt: string }) {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const expired = useTimeLeft(expiresAt) === 0;

  useEffect(() => {
    const show = (trigger: 'mouse' | 'back') => {
      if (alreadyShown() || checkoutOpen()) return false;
      markShown();
      setOpen(true);
      track('exit_offer_shown', { trigger }, scanId);
      return true;
    };

    // On every device: a touch laptop has a mouse too, and a phone never sends this.
    const leave = (e: MouseEvent) => {
      if (e.clientY <= 0) show('mouse');
    };
    document.documentElement.addEventListener('mouseleave', leave);
    const unhover = () => document.documentElement.removeEventListener('mouseleave', leave);
    if (!window.matchMedia('(hover: none), (pointer: coarse)').matches) return unhover;

    // Touch. One extra history entry for this same page, so the first Back press stays here and can be answered.
    // Browsers skip entries added before the person has touched the page, so it waits for that.
    const base = window.history.scrollRestoration;
    let guarded = onBackGuard(); // still there after a reload, or back from another page
    const taps = ['click', 'touchend', 'keydown'] as const;
    const unarm = () => taps.forEach((t) => window.removeEventListener(t, arm, true));
    const arm = () => {
      if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
      unarm();
      if (guarded || alreadyShown()) return;
      window.history.scrollRestoration = 'manual'; // or Back would also scroll to where the page was when this ran
      window.history.pushState({ [BACK_GUARD]: true }, '');
      window.history.scrollRestoration = base;
      guarded = true;
    };
    if (!guarded && !alreadyShown()) taps.forEach((t) => window.addEventListener(t, arm, { capture: true, passive: true }));

    const pop = () => {
      if (onBackGuard()) {
        guarded = true;
        return;
      }
      if (!guarded) return;
      guarded = false;
      window.history.scrollRestoration = base;
      // Nothing to say (already shown, or they are at the checkout): this Back press does what it would have done without us.
      // While paying it is our own checkout removing the entry (dropBackGuard), or a sheet that must stay.
      if (!show('back') && !isPaying()) window.history.back();
    };
    window.addEventListener('popstate', pop);
    return () => {
      unhover();
      unarm();
      window.removeEventListener('popstate', pop);
      window.history.scrollRestoration = base;
    };
  }, [scanId]);

  // Page behind stays put, focus stays inside, Escape closes.
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = 'hidden';
    primary.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return setOpen(false);
      if (e.key !== 'Tab') return;
      const all = panel.current?.querySelectorAll<HTMLElement>('button');
      if (!all?.length) return;
      const [first, last] = [all[0], all[all.length - 1]];
      const at = document.activeElement;
      if (e.shiftKey ? at === first : at === last) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (!panel.current?.contains(at)) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', key);
    return () => {
      root.style.overflow = before;
      window.removeEventListener('keydown', key);
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 sm:items-center" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div
        ref={panel}
        role="dialog"
        aria-modal
        aria-labelledby="exit-title"
        className="animate-sheet safe-bottom max-h-dvh w-full max-w-md overflow-y-auto rounded-t-3xl border border-b-0 border-line-strong bg-surface-2 px-5 pt-6 sm:rounded-b-3xl sm:border-b"
      >
        <h2 id="exit-title" className="text-[24px] font-medium leading-tight tracking-tight text-balance">
          {expired ? 'Wait — your report is still open' : `Wait — your report is still open for ${REPORT_TTL_HOURS}h`}
        </h2>
        <ExpiryCountdown expiresAt={expiresAt} className="mt-4" />
        <button
          ref={primary}
          type="button"
          onClick={() => {
            setOpen(false);
            openCheckout({ from: 'exit_intent' });
          }}
          className="btn-primary btn-danger mt-4"
        >
          Unlock my report
        </button>
        <button type="button" onClick={() => setOpen(false)} className="mb-1 mt-1 min-h-11 w-full py-3 text-sm text-mute underline underline-offset-2">
          No thanks, I&apos;ll stay exposed.
        </button>
      </div>
    </div>
  );
}
