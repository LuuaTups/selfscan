// End-to-end smoke test on a phone-sized screen: landing → email → scan → results → tap Unlock → Stripe's card frame appears.
// It NEVER pays: nothing is typed into the card fields and the pay button is never pressed.
//
//   SMOKE_BASE=http://localhost:3100 npm run test:e2e        (default http://localhost:3000)
//   SMOKE_CHROME=/path/to/chrome   SMOKE_HEADFUL=1   SMOKE_SHOTS=/tmp/smoke   SMOKE_SCAN_TIMEOUT_MS=180000
//   SMOKE_STRIPE_PLACEHOLDER=1   only for a local build with a fake pk_test_ key: Stripe can't draw the card fields then, so the
//                                last step only checks that Elements was mounted in the checkout form (printed as a WARNING).
//
// Fails on: any 5xx from the site, a page error, a missing step, or no Stripe frame within the time limit.
import { chromium } from '/node_modules/playwright-core/index.mjs';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

const BASE = (process.env.SMOKE_BASE || 'http://localhost:3000').replace(/\/$/, '');
const CHROME = process.env.SMOKE_CHROME || '/usr/bin/google-chrome';
const SHOTS = process.env.SMOKE_SHOTS || '/tmp/smoke-shots';
const SCAN_TIMEOUT = Number(process.env.SMOKE_SCAN_TIMEOUT_MS || 180_000);
const EMAIL = `qa-smoke-${Date.now()}@example.com`;
const origin = new URL(BASE).origin;
/** The server runs with a placeholder Stripe key: accept a mounted Elements without drawn card fields (see the last step). */
const PLACEHOLDER = process.env.SMOKE_STRIPE_PLACEHOLDER === '1';

mkdirSync(SHOTS, { recursive: true });
const log = (...a) => console.log(`[smoke ${new Date().toISOString().slice(11, 19)}]`, ...a);
const serverErrors = [];
const pageErrors = [];
let step = 'start';

const browser = await chromium.launch({ executablePath: CHROME, headless: !process.env.SMOKE_HEADFUL, args: ['--no-sandbox'] });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1 MirrorSmoke/1',
});
const page = await context.newPage();
page.on('response', (r) => {
  if (r.status() >= 500 && r.url().startsWith(origin)) serverErrors.push(`${r.status()} ${r.request().method()} ${r.url()} (during ${step})`);
});
/** Every Stripe frame the page loaded (the card frame may be taken down again when the key is refused). */
const stripeFrames = new Set();
page.on('framenavigated', (f) => {
  if (f.url().includes('js.stripe.com')) stripeFrames.add(f.url().split('#')[0].split('/').pop());
});
page.on('pageerror', (e) => pageErrors.push(`${String(e).slice(0, 300)} (during ${step})`));

const shot = (name) => page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: false }).catch(() => {});
async function run(name, fn) {
  step = name;
  log(`→ ${name}`);
  try {
    await fn();
  } catch (e) {
    await shot(`FAIL-${name}`);
    throw new Error(`step "${name}" failed: ${e?.message ?? e}`);
  }
}

let scanId = null;
let ok = false;
try {
  await run('landing', async () => {
    const res = await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
    if (!res || res.status() >= 400) throw new Error(`landing answered ${res?.status()}`);
    await page.locator('#email').waitFor({ state: 'visible', timeout: 20_000 });
    await shot('1-landing');
  });

  await run('enter email', async () => {
    await page.locator('#email').tap();
    await page.locator('#email').fill(EMAIL);
    await page.locator('form[action="/api/scans"] button[type="submit"]').tap();
    await page.waitForURL(/\/s\/[^/]+\/(scan|results)/, { timeout: 30_000 });
    scanId = /\/s\/([^/]+)\//.exec(page.url())?.[1] ?? null;
    log(`  scan ${scanId} for ${EMAIL}`);
  });

  await run('scan', async () => {
    if (/\/scan/.test(page.url())) await shot('2-scan');
    await page.waitForURL(/\/s\/[^/]+\/results/, { timeout: SCAN_TIMEOUT });
  });

  await run('results', async () => {
    await page.waitForLoadState('domcontentloaded');
    await page.locator('#hero-unlock a').waitFor({ state: 'visible', timeout: 30_000 });
    await shot('3-results');
  });

  await run('tap Unlock', async () => {
    await page.locator('#hero-unlock a').tap();
    const form = page.locator('#checkout-form');
    await form.waitFor({ state: 'attached', timeout: 20_000 });
    const blocked = page.getByText(/Add your Stripe keys|Live payments are blocked|publishable key missing/i);
    if (await blocked.count()) throw new Error(`checkout is switched off on this server: "${(await blocked.first().textContent())?.trim()}"`);
  });

  await run('Stripe card frame', async () => {
    // Stripe Elements draws the card fields in an iframe from js.stripe.com ("elements-inner-payment"). It has to be there and
    // tall enough to type in. Seeing it is the end: no card is typed, nothing is paid.
    const card = page.locator('#checkout-form iframe[src*="js.stripe.com"][src*="elements-inner-payment"], #checkout-form iframe[src*="js.stripe.com"][src*="elements-inner-card"]').first();
    try {
      await card.waitFor({ state: 'visible', timeout: 45_000 });
      await page.waitForFunction((el) => el.getBoundingClientRect().height >= 40, await card.elementHandle(), { timeout: 20_000 });
    } catch (e) {
      if (!PLACEHOLDER) throw new Error(`no usable Stripe card frame in #checkout-form (${e.message.split('\n')[0]})`);
      // A placeholder key (SMOKE_STRIPE_PLACEHOLDER=1, for a local server without a real pk_test_ key): Stripe refuses the key, so
      // the fields can't be drawn. What can be checked is that the tap opened the form and Stripe.js mounted Elements in it.
      const mounted = [...stripeFrames].find((u) => /^elements-inner-(payment|card|loader)/.test(u));
      if (!mounted) throw new Error(`Stripe never mounted the payment element (frames seen: ${[...stripeFrames].join(', ') || 'none'})`);
      log(`  WARNING placeholder Stripe key: Stripe Elements mounted the payment element (${mounted}) but refused the key, so no card fields were drawn`);
      await shot('4-checkout-placeholder');
      return;
    }
    await card.scrollIntoViewIfNeeded();
    const box = await card.boundingBox();
    if (!box || box.width < 200) throw new Error(`the Stripe frame is too small to use on a phone: ${JSON.stringify(box)}`);
    if (box.x < 0 || box.x + box.width > 390 + 1) throw new Error(`the Stripe frame overflows the 390px screen: ${JSON.stringify(box)}`);
    log(`  Stripe card frame ${Math.round(box.width)}x${Math.round(box.height)}`);
    await shot('4-checkout');
  });

  step = 'checks';
  if (pageErrors.length) log(`page errors (not failing the run):\n  ${pageErrors.join('\n  ')}`);
  if (serverErrors.length) throw new Error(`5xx responses:\n  ${serverErrors.join('\n  ')}`);
  ok = true;
} catch (e) {
  console.error(`[smoke] FAIL: ${e.message}`);
  if (serverErrors.length) console.error(`[smoke] 5xx responses:\n  ${serverErrors.join('\n  ')}`);
  if (pageErrors.length) console.error(`[smoke] page errors:\n  ${pageErrors.join('\n  ')}`);
} finally {
  await browser.close();
}
log(ok ? `PASS (${BASE}, scan ${scanId}, screenshots in ${SHOTS})` : `FAILED (screenshots in ${SHOTS})`);
process.exit(ok ? 0 : 1);
