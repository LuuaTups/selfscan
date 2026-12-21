'use client';

import { useState } from 'react';
import { RemoteImage } from '@/components/RemoteImage';

const hostOf = (url: string) => new URL(url).hostname.replace(/^www\./, '');

/** The paid side of BlurredMediaPreview: every photo the scans returned, sharp, each with a link to where it is hosted. The same list by the same rules (lib/photos.ts), size included. */
export function DiscoveredMedia({ images: found, name }: { images: string[]; name: string }) {
  const [junk, setJunk] = useState<string[]>([]);
  const images = found.filter((u) => !junk.includes(u));
  if (!images.length) return null;
  return (
    <section className="mt-12 md:mt-16" aria-labelledby="discovered-media">
      <h2 id="discovered-media" className="text-[26px] font-medium leading-tight tracking-tight sm:text-[34px]">
        {images.length} indexed photo{images.length === 1 ? '' : 's'} found
      </h2>
      <ul className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
        {images.map((url) => (
          <li key={url} className="card min-w-0 overflow-hidden">
            <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="group block -outline-offset-2!">
              <span className="relative block aspect-square overflow-hidden bg-surface-2">
                <RemoteImage
                  src={url}
                  onJunk={() => setJunk((j) => (j.includes(url) ? j : [...j, url]))}
                  alt={`Image hosted on ${hostOf(url)}`}
                  className="absolute inset-0 h-full w-full object-cover"
                  fallback={<span className="absolute inset-0 grid place-items-center p-4 text-center text-[13px] leading-snug text-mute">This site doesn&apos;t let its image load here. Open it at the source.</span>}
                />
              </span>
              <span className="flex items-center gap-2 px-3 py-3 text-[13px]">
                <span className="min-w-0 flex-1 truncate text-mute">{hostOf(url)}</span>
                <span className="shrink-0 text-silver group-hover:text-white">Source ↗</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-3 max-w-[68ch] text-[12px] leading-snug text-mute [overflow-wrap:anywhere]">
        Returned by searches for {name}. Matched by search, not by face, so some may show other people or things.
      </p>
    </section>
  );
}
