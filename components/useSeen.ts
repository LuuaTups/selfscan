'use client';

import { useEffect, useRef, useState } from 'react';

/** True once the element has scrolled into view (`amount` = the share of it that has to show). Stays true. */
export function useSeen<T extends HTMLElement>(amount = 0) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        setSeen(true);
        io.disconnect();
      },
      { threshold: amount },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [amount]);
  return [ref, seen] as const;
}
