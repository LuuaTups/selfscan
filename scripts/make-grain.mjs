// Generates public/grain.png: one seamless 128×128 tile of monochrome film grain for .grain (app/globals.css).
// It replaces an inline SVG feTurbulence filter, which was slow to rasterize on mobile (the hero's LCP element).
// Same look: light grey (#EDEDF2) specks whose alpha follows fine fractal noise through the old colour matrix
// (alpha' = 1.6·a − 0.55). The element's own opacity (0.06) and mask stay in CSS.
// Run: node scripts/make-grain.mjs
import { writeFileSync } from 'node:fs';
import sharp from 'sharp';

const N = 128;
const LEVELS = 16; // alpha steps: invisible at 6% opacity, and it keeps the file a few KB

// Seeded, so the tile is the same on every run.
let seed = 0x9e3779b9;
const rand = () => {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return (seed >>> 0) / 0x100000000;
};
const gauss = () => Math.sqrt(-2 * Math.log(rand() || 1e-9)) * Math.cos(2 * Math.PI * rand());

// Two octaves like the filter's numOctaves=2: per-pixel noise plus a softer one at half the frequency, wrapped so it tiles.
const white = Float64Array.from({ length: N * N }, gauss);
const coarse = Float64Array.from({ length: (N / 2) * (N / 2) }, gauss);
const at = (x, y) => white[((y + N) % N) * N + ((x + N) % N)];
const coarseAt = (x, y) => {
  const M = N / 2;
  const fx = x / 2, fy = y / 2;
  const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
  const c = (i, j) => coarse[((j + M) % M) * M + ((i + M) % M)];
  return (c(x0, y0) * (1 - tx) + c(x0 + 1, y0) * tx) * (1 - ty) + (c(x0, y0 + 1) * (1 - tx) + c(x0 + 1, y0 + 1) * tx) * ty;
};

const raw = Buffer.alloc(N * N * 4);
const vals = new Float64Array(N * N);
for (let y = 0; y < N; y++)
  for (let x = 0; x < N; x++) {
    // A light blur takes the edge off single pixels, as the filter's baseFrequency .82 does.
    const fine = (4 * at(x, y) + at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1)) / 8;
    vals[y * N + x] = fine + 0.5 * coarseAt(x, y);
  }
const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length);
for (let i = 0; i < N * N; i++) {
  const a = 0.5 + ((vals[i] - mean) / sd) * 0.16; // fractalNoise alpha: about 0.5 ± 0.16
  const out = Math.min(1, Math.max(0, 1.6 * a - 0.55));
  const q = Math.round(out * (LEVELS - 1)) / (LEVELS - 1);
  raw[i * 4] = 0xed;
  raw[i * 4 + 1] = 0xed;
  raw[i * 4 + 2] = 0xf2;
  raw[i * 4 + 3] = Math.round(q * 255);
}

const png = await sharp(raw, { raw: { width: N, height: N, channels: 4 } }).png({ palette: true, colours: LEVELS, compressionLevel: 9, effort: 10 }).toBuffer();
writeFileSync(new URL('../public/grain.png', import.meta.url), png);
console.log(`public/grain.png: ${N}×${N}, ${png.length} bytes`);
