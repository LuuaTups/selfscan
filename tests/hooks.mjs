import { existsSync, statSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXT = ['.ts', '.tsx', '/index.ts'];

function file(base) {
  if (existsSync(base) && statSync(base).isFile()) return base;
  for (const e of EXT) if (existsSync(base + e)) return base + e;
  return null;
}

export async function resolve(spec, ctx, next) {
  if (spec === 'server-only') return { url: 'data:text/javascript,', shortCircuit: true };
  if (spec === 'stripe') return { url: pathToFileURL(path.join(ROOT, 'tests/fakes/stripe.mjs')).href, shortCircuit: true };
  let base = null;
  if (spec.startsWith('@/')) base = path.join(ROOT, spec.slice(2));
  else if ((spec.startsWith('./') || spec.startsWith('../')) && ctx.parentURL?.startsWith('file:') && !ctx.parentURL.includes('/node_modules/')) {
    base = path.resolve(path.dirname(fileURLToPath(ctx.parentURL)), spec);
  }
  if (base) {
    const f = file(base);
    if (f) return { url: pathToFileURL(f).href, shortCircuit: true };
  }
  try {
    return await next(spec, ctx);
  } catch (e) {
    // Packages without an "exports" map (next/headers) are imported without the .js their files have.
    if (e?.code === 'ERR_MODULE_NOT_FOUND' && !spec.startsWith('.') && !path.extname(spec)) return next(`${spec}.js`, ctx);
    throw e;
  }
}
