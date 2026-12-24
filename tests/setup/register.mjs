// Loaded with `node --import ./tests/setup/register.mjs` before every unit-test file (each file runs in its own process).
//
//  1. A clean, offline environment: no real database, Stripe, email or AI key can leak in from the shell, and every test file
//     gets its own fresh PGlite directory under /tmp (removed again on exit).
//  2. Module hooks so the app's TypeScript runs on plain Node (type stripping): the `@/` alias, extensionless imports, and
//     stubs for the Next.js request APIs, `server-only` and the Stripe SDK (tests/stubs/*).
import { mkdtempSync, rmSync, existsSync, statSync, readFileSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { after } from 'node:test';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const STUBS = path.join(ROOT, 'tests', 'stubs');

// ---- 1. environment ---------------------------------------------------------------------------------------------------
for (const k of Object.keys(process.env)) {
  if (/^(DATABASE_URL|STRIPE_|NEXT_PUBLIC_STRIPE_|RESEND_|SMTP_|ANTHROPIC_|TAVILY_|EXA_|BRAVE_|BING_|SEARXNG_|SERPER_|XON_|ADMIN_|CRON_|ANALYTICS_)/.test(k)) delete process.env[k];
}
Object.assign(process.env, {
  NODE_ENV: 'test',
  SEARCH_PROVIDER: 'mock',
  MOCK_SPEED: '1000',
  SESSION_SECRET: 'unit-test-session-secret',
  APP_URL: 'http://test.local',
  SUPPORT_EMAIL: 'support@test.local',
  BREACH_CHECK: 'off',
  SMTP_GAP_MS: '0',
});
const dir = mkdtempSync(path.join(tmpdir(), 'pglite-test-'));
if (!dir.startsWith('/tmp/pglite-test-')) throw new Error(`refusing to use PGlite dir ${dir}`);
process.env.PGLITE_DIR = dir;
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
// When a file's tests are done, close its database: PGlite's Postgres keeps a 10 s timer that would hold the process open.
// (No --test-force-exit: with several files at once it ended the run before late files reported, losing their tests.)
after(async () => {
  const db = globalThis.__db;
  if (db) await (await db.catch(() => null))?.close?.();
});

// No network: every fetch goes to the handler a test installed (tests/helpers.ts → onFetch), or fails loudly.
globalThis.__fetchLog = [];
globalThis.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  globalThis.__fetchLog.push({ url, init });
  const h = globalThis.__fetchHandler;
  const res = h ? await h(url, init) : undefined;
  if (res) return res;
  throw new Error(`network is disabled in unit tests: ${url}`);
};

// ---- 2. module hooks --------------------------------------------------------------------------------------------------
const EXTS = ['.ts', '.tsx', '.mjs', '.js', '/index.ts', '/index.tsx'];
const isFile = (p) => existsSync(p) && statSync(p).isFile();
function withExt(abs) {
  if (isFile(abs)) return abs;
  for (const e of EXTS) if (isFile(abs + e)) return abs + e;
  return null;
}
const stub = (name) => ({ url: pathToFileURL(path.join(STUBS, name)).href, shortCircuit: true, format: 'module' });
const inStubs = (parentURL) => !!parentURL && parentURL.startsWith(pathToFileURL(STUBS).href);
const inApp = (parentURL) => !!parentURL && parentURL.startsWith(pathToFileURL(ROOT).href) && !parentURL.includes('/node_modules/');

// JSX: type stripping can't compile it, so .tsx files of the app (pages, OG images) go through TypeScript's transpiler.
let ts = null;
const require = createRequire(import.meta.url);

registerHooks({
  load(url, context, next) {
    if (url.startsWith('file:') && url.endsWith('.tsx') && !url.includes('/node_modules/')) {
      ts ??= require('typescript');
      const src = readFileSync(fileURLToPath(url), 'utf8');
      const out = ts.transpileModule(src, {
        fileName: fileURLToPath(url),
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, verbatimModuleSyntax: false },
      });
      return { format: 'module', source: out.outputText, shortCircuit: true };
    }
    return next(url, context);
  },
  resolve(specifier, context, next) {
    if (specifier === 'server-only') return stub('empty.mjs');
    if (!inStubs(context.parentURL) && inApp(context.parentURL)) {
      if (specifier === 'next/headers') return stub('next-headers.mjs');
      if (specifier === 'next/server') return stub('next-server.mjs');
      if (specifier === 'next/og') return stub('next-og.mjs');
      if (specifier === 'stripe') return stub('stripe.mjs');
    }
    // next has no "exports" map, so ESM needs the file name: next/navigation → next/navigation.js
    if (/^next\/[a-z-]+$/.test(specifier)) return next(`${specifier}.js`, context);
    let abs = null;
    if (specifier.startsWith('@/')) abs = path.join(ROOT, specifier.slice(2));
    else if ((specifier.startsWith('./') || specifier.startsWith('../')) && inApp(context.parentURL)) abs = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
    if (abs) {
      const found = withExt(abs);
      if (found) return { url: pathToFileURL(found).href, shortCircuit: true };
    }
    return next(specifier, context);
  },
});
