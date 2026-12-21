'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Candidate } from '@/lib/search/types';
import { Avatar, Favicon, Spinner } from '@/components/ui';
import { track } from '@/components/track';
import { IconPin } from '@/components/icons';

/** One tap = this is me → results. (No photos of other people with the same name.) */
export function Picker({ scanId, candidates, counts, initial }: { scanId: string; candidates: Candidate[]; counts: Record<string, number>; initial: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function choose(id: string) {
    if (busy) return;
    track('cta_tap', { cta: 'this_is_me', none: id === 'none' }, scanId);
    setBusy(id);
    setError(null);
    const res = await fetch(`/api/scans/${scanId}/choose`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ candidateId: id }) });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error ?? 'Could not save that. Try again.');
      setBusy(null);
      return;
    }
    window.scrollTo(0, 0); // Next keeps the old offset when the new page's top is partly visible, under our sticky header
    router.push(`/s/${scanId}/results`);
  }

  return (
    <>
      <div className="mt-6 grid grid-cols-1 gap-2.5 md:grid-cols-2">
        {candidates.map((c) => {
          const on = busy === c.id || (!busy && initial === c.id);
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => choose(c.id)}
              disabled={!!busy}
              className={`flex min-h-[84px] items-center gap-4 rounded-2xl border p-4 text-left transition-colors ${on ? 'border-silver bg-surface-3' : 'border-line bg-surface hover:border-line-strong hover:bg-surface-2'}`}
            >
              <Avatar name={c.name} size={44} />
              <div className="min-w-0 flex-1">
                {c.headline && <p className="truncate text-[16px] font-medium">{c.headline}</p>}
                {c.location && (
                  <p className={`flex items-center gap-1 truncate ${c.headline ? 'text-[14px] text-mute' : 'text-[16px] font-medium'}`}>
                    <IconPin size={14} /> {c.location}
                  </p>
                )}
                {!c.headline && !c.location && <p className="text-[16px] font-medium">{c.name}</p>}
                <div className="mt-1.5 flex items-center gap-1.5">
                  {c.sources.slice(0, 5).map((d) => (
                    <Favicon key={d} domain={d} size={15} />
                  ))}
                  {counts[c.id] != null && <span className="num ml-1 text-[12px] text-mute">{counts[c.id]} results</span>}
                </div>
              </div>
              {busy === c.id ? <Spinner className="h-5 w-5 text-silver" /> : <span className="shrink-0 text-[14px] font-medium text-silver underline decoration-line-strong underline-offset-4">This is me</span>}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        onClick={() => choose('none')}
        disabled={!!busy}
        className="btn-ghost mt-3"
      >
        {busy === 'none' ? <Spinner className="h-5 w-5" /> : 'None of these is me'}
      </button>
      {error && <p className="mt-3 text-sm text-danger-ink" role="alert">{error}</p>}
    </>
  );
}
