'use client';

import { useEffect, useState } from 'react';
import { photoSized } from '@/lib/photos';
import { RemoteImage } from './RemoteImage';
import { UnlockBadge, UnlockTap } from './UnlockTap';
import { IconLock } from './icons';

const MAX = 4;
/** Two across on a phone, so a tile is large enough to stop at; one row from md up. */
const GRID = ['', 'grid-cols-1', 'grid-cols-2', 'grid-cols-2 md:grid-cols-3', 'grid-cols-2 md:grid-cols-4'];
const SHAPE = ['', 'aspect-[2/1] md:aspect-[4/1]', 'aspect-[4/5] md:aspect-[5/2]', 'aspect-square md:aspect-[4/3]', 'aspect-square md:aspect-[4/5]'];

/**
 * Only photos the search really returned (lib/photos.ts), half hidden. One that can't be loaded loses its tile and the next one moves up;
 * nothing is ever put in its place. One that turns out to be the size of an icon or a divider is no photo, so it leaves the count as well.
 * A photo whose host blocks previews stays counted: it is still indexed, and the report links to it.
 */
export function BlurredMediaPreview({ scanId, images: found, className = '' }: { scanId: string; images: string[]; className?: string }) {
  const [failed, setFailed] = useState<string[]>([]);
  const [junk, setJunk] = useState<string[]>([]);
  const drop = (url: string) => setJunk((j) => (j.includes(url) ? j : [...j, url]));
  const images = found.filter((u) => !junk.includes(u));
  const alive = images.filter((u) => !failed.includes(u));
  const shown = alive.slice(0, MAX);
  const n = shown.length;
  const more = images.length - n;

  // The ones without a tile are measured too, or "+3 more" could be counting icons.
  const list = found.join('\n');
  useEffect(() => {
    const probes = list.split('\n').slice(MAX).map((url) => {
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.fetchPriority = 'low';
      img.onload = () => {
        if (!photoSized(img.naturalWidth, img.naturalHeight)) drop(url);
      };
      img.src = url;
      return img;
    });
    return () => probes.forEach((img) => (img.onload = null));
  }, [list]);

  if (!images.length) return null;

  return (
    <section aria-labelledby="media-title" className={className}>
      <h2 id="media-title" className="section-title">
        {images.length} indexed photo{images.length === 1 ? '' : 's'} found — tap to reveal
      </h2>
      {n === 0 && (
        <UnlockTap scanId={scanId} row={{ source: 'image', category: 'media_preview' }} surface="media_preview" item="images_no_preview" className="ev-card mt-5 border-b border-b-line-strong py-5">
          <span className="flex items-center gap-3 sm:gap-4">
            <span className="min-w-0 flex-1 text-[15px] leading-snug text-mute">The sites hosting {images.length === 1 ? 'it block' : 'them block'} previews. Your report links to {images.length === 1 ? 'it' : 'each one'} at its source.</span>
            <UnlockBadge />
          </span>
        </UnlockTap>
      )}
      <div className={n ? `mt-5 grid gap-2 sm:gap-3 ${GRID[n]}` : 'hidden'}>
        {shown.map((url, i) => (
          <UnlockTap key={url} scanId={scanId} row={{ source: 'image', category: 'media_preview' }} surface="media_preview" item={`image_${i + 1}`} className={`media-tile relative overflow-hidden rounded-2xl bg-surface ${SHAPE[n]} ${n === 3 && i === 0 ? 'max-md:col-span-2 max-md:aspect-[2/1]' : ''}`}>
            <RemoteImage src={url} alt="" className="media-veil absolute inset-0 h-full w-full object-cover" onFail={() => setFailed((f) => (f.includes(url) ? f : [...f, url]))} onJunk={() => drop(url)} />
            <span className="media-shade absolute inset-0" aria-hidden />
            <span className="absolute inset-x-3 bottom-2.5 flex items-center justify-between gap-2 whitespace-nowrap text-[13px] font-medium leading-none text-white sm:bottom-3">
              <span className="flex items-center gap-2"><IconLock size={15} /> Tap to reveal</span>
              {i === n - 1 && more > 0 && <span className="tabular-nums">+{more}<span className="max-sm:sr-only"> more</span></span>}
            </span>
            <span className="sr-only">Image {i + 1}, locked.</span>
          </UnlockTap>
        ))}
      </div>
      <p className="mt-3 max-w-[68ch] text-[12px] leading-snug text-mute">Matched by search, not by face, so some may show someone else.</p>
    </section>
  );
}

/** Shown when the first pass brought up no images: what the paid scan does next. */
export function ArchiveSweep({ scanId }: { scanId: string }) {
  return (
    <UnlockTap
      scanId={scanId}
      label="Deep Archive & Image Sweep"
      row={{ source: 'archive', category: 'media_preview' }}
      surface="media_preview"
      item="deep_archive_sweep"
      className="ev-card border-b border-b-line-strong py-5"
    >
      <span className="flex items-center gap-3 sm:gap-4">
        <span className="min-w-0 flex-1">
          <span className="block text-[18px] font-medium leading-snug tracking-tight">Deep archives: not checked yet</span>
          <span className="mt-1 block text-[13px] leading-snug text-mute">Wayback snapshots and image hosts are searched the moment you unlock.</span>
        </span>
        <UnlockBadge />
      </span>
    </UnlockTap>
  );
}
