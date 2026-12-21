'use client';

import { useMemo } from 'react';

// The live radar. Every node is one real source of this scan: it sits on its group's ring from the start and lights up
// only when the scan reports back on it. Nothing here is decorative data.

export type MapSource = { id: string; name: string; state: 'waiting' | 'checking' | 'clear' | 'hit'; hits: number };

/** Rings from the centre out, in the same order as the counters under the map. */
export const RINGS = ['Social profiles', 'Old accounts', 'Web, news & photos', 'Data brokers'] as const;
const R = [66, 102, 138, 176];

const SOCIAL = new Set(['linkedin', 'instagram', 'facebook', 'tiktok', 'x', 'youtube', 'github', 'strava']);
const OLD = new Set(['reddit', 'pinterest', 'gravatar', 'myspace', 'archive', 'venmo', 'soundcloud', 'tumblr', 'aboutme', 'quora', 'stackoverflow', 'hackernews', 'disqus', 'xposedornot']);
const WEB = new Set(['google', 'gimages', 'news', 'web', 'medium', 'flickr', 'imgur', 'deviantart', '500px', 'pastebin']);
const ringOf = (id: string) => (SOCIAL.has(id) ? 0 : OLD.has(id) ? 1 : WEB.has(id) ? 2 : 3);

/** Crimson only for data brokers; every other hit is amber. */
export const isBrokerSource = (id: string) => ringOf(id) === 3;
const tint = (id: string) => (isBrokerSource(id) ? '#EF233C' : '#FBBF24');

const at = (r: number, deg: number) => {
  const a = (deg * Math.PI) / 180;
  return [200 + r * Math.cos(a), 200 + r * Math.sin(a)] as const;
};
/** One 2.5° slice of the sweep; 40 of them with falling opacity make a trailing glow without visible steps. */
const STEPS = 40;
const slice = (i: number) => {
  const [x1, y1] = at(190, -i * 2.5);
  const [x2, y2] = at(190, -(i + 1) * 2.5);
  return `M200 200 L${x1.toFixed(2)} ${y1.toFixed(2)} A190 190 0 0 0 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
};
const SLICES = Array.from({ length: STEPS }, (_, i) => ({ d: slice(i), o: Number((0.22 * (1 - i / STEPS) ** 2.2).toFixed(4)) }));

/** Names for the newest hits, newest first. One that would cover another name or the centre is left out. */
function placeLabels(hits: MapSource[], pos: Map<string, { x: number; y: number }>) {
  const out = new Map<string, { x: number; y: number; w: number }>();
  for (const s of hits) {
    const p = pos.get(s.id);
    if (!p) continue;
    const w = s.name.length * 7 + 8;
    const x = Math.min(396 - w / 2, Math.max(4 + w / 2, p.x));
    const below = p.y + 21;
    const above = p.y - 14;
    const free = (y: number) =>
      Math.hypot(Math.max(0, Math.abs(x - 200) - w / 2), y - 4 - 200) > 52 && [...out.values()].every((o) => Math.abs(o.y - y) > 14 || Math.abs(o.x - x) > (o.w + w) / 2);
    const y = (p.y > 200 ? [below, above] : [above, below]).find(free);
    if (y !== undefined) out.set(s.id, { x, y, w });
  }
  return out;
}

export function ExposureMap({ name, sources, scanning }: { name: string; sources: MapSource[]; scanning: boolean }) {
  // Positions depend only on the planned source list, so nodes never jump while the scan runs.
  const ids = sources.map((s) => s.id).join();
  const pos = useMemo(() => {
    const out = new Map<string, { x: number; y: number }>();
    const rings: string[][] = [[], [], [], []];
    for (const id of ids ? ids.split(',') : []) rings[ringOf(id)].push(id);
    rings.forEach((list, ring) =>
      list.forEach((id, i) => {
        const [x, y] = at(R[ring], 22 + ring * 31 + (i * 360) / list.length);
        out.set(id, { x, y });
      }),
    );
    return out;
  }, [ids]);

  // Names for the latest hits only, so labels never pile up.
  const hits = sources.filter((s) => s.state === 'hit');
  const labels = placeLabels(hits.slice(-5).reverse(), pos);
  const words = name.trim().split(/\s+/);
  const host = name.lastIndexOf('@');
  const clip = (s: string) => (s.length > 15 ? `${s.slice(0, 14)}…` : s);
  const lines = host > 0 ? [clip(name.slice(0, host)), clip(name.slice(host))] : words.length > 1 ? [words[0], words[words.length - 1]] : [name];
  const longest = Math.max(...lines.map((l) => l.length));
  const size = Math.min(16, 78 / (longest * 0.6));

  return (
    <svg viewBox="0 0 400 400" className="h-auto w-full" role="img" aria-label={`Exposure map for ${name}: ${hits.length} sources with results so far`}>
      <defs>
        <radialGradient id="map-glow">
          <stop offset="0" stopColor="#202431" />
          <stop offset="1" stopColor="#111217" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="map-beam" gradientUnits="userSpaceOnUse" x1="200" y1="0" x2="390" y2="0">
          <stop offset="0.2" stopColor="#DFE5EB" stopOpacity="0" />
          <stop offset="1" stopColor="#F3F6F9" stopOpacity=".8" />
        </linearGradient>
      </defs>
      <circle cx="200" cy="200" r="196" fill="url(#map-glow)" />
      {R.map((r) => (
        <circle key={r} cx="200" cy="200" r={r} fill="none" stroke="rgba(223,229,235,.11)" />
      ))}
      <circle cx="200" cy="200" r="194" fill="none" stroke="rgba(223,229,235,.16)" strokeDasharray="1 5.1" strokeWidth="5" />

      {scanning && (
        <g className="radar-sweep">
          {SLICES.map((s) => (
            <path key={s.d} d={s.d} fill="#DFE5EB" opacity={s.o} />
          ))}
          <line x1="200" y1="200" x2="390" y2="200" stroke="url(#map-beam)" strokeWidth="1.25" />
          <circle cx="390" cy="200" r="2" fill="#F3F6F9" />
        </g>
      )}

      {hits.map((s) => {
        const p = pos.get(s.id);
        return p && <line key={s.id} x1="200" y1="200" x2={p.x} y2={p.y} stroke={tint(s.id)} strokeOpacity=".22" />;
      })}

      <circle cx="200" cy="200" r="46" fill="#111217" stroke="rgba(223,229,235,.35)" />
      <text x="200" y={200 - (lines.length - 1) * size * 0.62} textAnchor="middle" dominantBaseline="central" fill="#F3F6F9" fontSize={size} fontWeight="500">
        {lines.map((l, i) => (
          <tspan key={i} x="200" dy={i ? size * 1.24 : 0}>
            {l}
          </tspan>
        ))}
      </text>

      {sources.map((s) => {
        const p = pos.get(s.id);
        if (!p) return null;
        if (s.state === 'hit')
          return (
            <g key={s.id}>
              <circle className="ping-ring" cx={p.x} cy={p.y} r="6" fill="none" stroke={tint(s.id)} strokeWidth="1.5" />
              <circle className="ping-ring ping-ring-late" cx={p.x} cy={p.y} r="6" fill="none" stroke={tint(s.id)} />
              <circle cx={p.x} cy={p.y} r="15" fill="none" stroke={tint(s.id)} strokeOpacity=".22" />
              <circle cx={p.x} cy={p.y} r="11" fill={tint(s.id)} opacity=".18" />
              <circle cx={p.x} cy={p.y} r="5.5" fill={tint(s.id)} />
              {labels.has(s.id) && (
                <text
                  x={labels.get(s.id)!.x}
                  y={labels.get(s.id)!.y}
                  textAnchor="middle"
                  fill="#DFE5EB"
                  fontSize="11.5"
                  className="num"
                  stroke="#111217"
                  strokeWidth="4"
                  paintOrder="stroke"
                >
                  {s.name}
                </text>
              )}
            </g>
          );
        return (
          <circle
            key={s.id}
            cx={p.x}
            cy={p.y}
            r={s.state === 'checking' ? 4.5 : 3.5}
            className={s.state === 'checking' ? 'animate-pulse-dot' : ''}
            fill={s.state === 'clear' ? '#111217' : s.state === 'checking' ? '#DFE5EB' : '#2b303b'}
            stroke={s.state === 'clear' ? '#6B7583' : 'none'}
          />
        );
      })}
    </svg>
  );
}
