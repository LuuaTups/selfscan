import 'server-only';
import { createHash } from 'node:crypto';
import { IS_PROD } from './config';

// A/B flags. Each visitor is bucketed deterministically from their visitor id, so the
// same person always sees the same variant (server and client agree). Prices are never tested.
// Pin a variant for everyone with FLAGS_FORCE="headline=forgot,paywallHeadline=A".
// In dev you can also add ?ff=paywallHeadline:B,headline:forgot to any URL.

const EXPERIMENTS = {
  headline: { variants: ['default', 'recruiters', 'forgot'], weights: [1, 1, 1] }, // only used when the ad sends no ?hook=
  paywallHeadline: { variants: ['A', 'B', 'C', 'D'], weights: [1, 1, 1, 1] },
  // Results copy, 50/50: 'curiosity' names this scan's real matched categories and counts in the headline and unlock buttons.
  // Bucketed from the visitor's `vid` cookie (proxy.ts), so a visitor keeps their arm across visits. Never changes a price or term.
  conv_copy_v1: { variants: ['control', 'curiosity'], weights: [1, 1] },
} as const;

export type ConvCopy = Flags['conv_copy_v1'];

type Experiments = typeof EXPERIMENTS;
export type Flags = { [K in keyof Experiments]: Experiments[K]['variants'][number] };

function bucket(visitorId: string, name: string, weights: readonly number[]) {
  const h = createHash('sha256').update(`${name}:${visitorId}`).digest();
  const r = h.readUInt32BE(0) / 0xffffffff;
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  let acc = 0;
  for (let i = 0; i < weights.length; i++) {
    acc += weights[i] / total;
    if (r <= acc) return i;
  }
  return weights.length - 1;
}

function parseOverrides(s: string | undefined | null, sep: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (s || '').split(',')) {
    const [k, v] = part.split(sep).map((x) => x?.trim());
    if (k && v) out[k] = v;
  }
  return out;
}

export function getFlags(visitorId: string, devOverride?: string | null): Flags {
  const forced = { ...parseOverrides(process.env.FLAGS_FORCE, '='), ...(IS_PROD ? {} : parseOverrides(devOverride, ':')) };
  const flags: Record<string, string> = {};
  for (const [name, exp] of Object.entries(EXPERIMENTS)) {
    const variants = exp.variants as readonly string[];
    const f = forced[name];
    flags[name] = f && variants.includes(f) ? f : variants[bucket(visitorId, name, exp.weights)];
  }
  return flags as Flags;
}
