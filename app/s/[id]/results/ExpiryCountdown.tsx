'use client';

import { useEffect, useState } from 'react';
import { REPORT_TTL_HOURS } from '@/lib/expiry';

/** 5025000 → "01:23:45". Rounded up, so it reads 00:00:00 only once the moment has passed. */
function hms(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':');
}

/** Milliseconds until `expiresAt`, never below 0. null until mounted: the server's clock would not match the first client render. */
export function useTimeLeft(expiresAt: string): number | null {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const end = new Date(expiresAt).getTime();
    const tick = () => {
      const ms = Math.max(0, end - Date.now());
      setLeft(ms);
      if (ms === 0) clearInterval(t); // expired for good: it never starts over
    };
    const t = setInterval(tick, 1000);
    tick();
    return () => clearInterval(t);
  }, [expiresAt]);
  return left;
}

/** The real time left on this scan (scans.expires_at). At zero it says "Last chance"; unlocking keeps working. */
export function ExpiryCountdown({ expiresAt, className = '' }: { expiresAt: string; className?: string }) {
  const left = useTimeLeft(expiresAt);
  const over = left === 0;
  return (
    <div className={`flex min-h-12 items-center justify-between gap-3 border-y border-line py-3 text-[14px] leading-snug ${className}`}>
      {over ? (
        <p className="min-w-0 text-silver">
          <b className="font-medium text-ink">Last chance</b> · You can still unlock this report.
        </p>
      ) : (
        <>
          <p className="min-w-0 text-silver">Your report is cached for {REPORT_TTL_HOURS} hours</p>
          <span role="timer" aria-label="Time left" className="num shrink-0 text-[17px] text-ink">
            {left === null ? '--:--:--' : hms(left)}
          </span>
        </>
      )}
    </div>
  );
}
