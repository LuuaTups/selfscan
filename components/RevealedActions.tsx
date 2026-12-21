'use client';

import { useState } from 'react';
import Link from 'next/link';
import { track } from './track';

type Choice = 'me' | 'not_me';

/** On the one free finding: open the real page to verify it, and say whether it's you. */
export function RevealedActions({ scanId, url, domain, canRepick }: { scanId: string; url: string | null; domain: string; canRepick: boolean }) {
  const [choice, setChoice] = useState<Choice | null>(null);

  function choose(c: Choice) {
    if (c === choice) return;
    setChoice(c);
    track('ownership_confirm', { choice: c, domain }, scanId);
  }

  const button = (c: Choice, text: string, on: string) => (
    <button
      type="button"
      aria-pressed={choice === c}
      onClick={() => choose(c)}
      className={`h-11 rounded-xl border text-[14px] font-medium transition-colors ${choice === c ? on : 'border-line-strong bg-surface-2 text-silver hover:bg-surface-3'}`}
    >
      {choice === c ? '✓ ' : ''}
      {text}
    </button>
  );

  return (
    <div className="mt-4 border-t border-line pt-3">
      {url && (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => track('check_source_click', { domain }, scanId)}
          className="link mb-3 inline-block py-1 text-[15px]"
        >
          Check it yourself ↗
        </a>
      )}
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Is this you?">
        {button('me', 'This is me', 'border-accent bg-accent text-accent-ink')}
        {button('not_me', 'Not me', 'border-warn/60 bg-warn/10 text-warn-ink')}
      </div>
      <p className="text-[13px] leading-snug text-mute" aria-live="polite">
        {choice === 'me' && <span className="mt-2 block">Confirmed. This one is yours.</span>}
        {choice === 'not_me' && (
          <span className="mt-2 block">
            Thanks for telling us.{' '}
            {canRepick ? (
              <Link href={`/s/${scanId}/pick`} className="link">
                Pick a different profile
              </Link>
            ) : (
              'People can share a name or a handle, so check the other results too.'
            )}
          </span>
        )}
      </p>
    </div>
  );
}
