'use client';

import { useState } from 'react';
import { photoSized } from '@/lib/photos';

/**
 * An image on someone else's site. Many block hotlinking or have gone, so a failed one is replaced by `fallback`
 * and never shows as a broken icon. The other site isn't told which page it was opened from.
 * With `onJunk`, one that loads at the size of an icon or a divider goes the same way, and is reported there instead.
 */
export function RemoteImage({ src, alt, className, style, fallback, onFail, onJunk }: { src: string; alt: string; className?: string; style?: React.CSSProperties; fallback?: React.ReactNode; onFail?: () => void; onJunk?: () => void }) {
  const [failed, setFailed] = useState(false);
  const fail = () => {
    setFailed(true);
    onFail?.();
  };
  const check = (el: HTMLImageElement) => {
    if (!onJunk || !el.naturalWidth || photoSized(el.naturalWidth, el.naturalHeight)) return;
    setFailed(true);
    onJunk();
  };
  if (failed) return <>{fallback}</>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      // It may have loaded or failed before React was listening.
      ref={(el) => {
        if (!el?.complete) return;
        if (el.naturalWidth) check(el);
        else fail();
      }}
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      decoding="async"
      onLoad={(e) => check(e.currentTarget)}
      onError={fail}
      className={className}
      style={style}
    />
  );
}
