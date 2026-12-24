# Tests

## Unit: `npm test`

`node:test` on plain Node (no extra dependencies). `tests/setup/register.mjs` is loaded first in every test file's process:

- a clean offline environment: Stripe/DB/email/search keys from the shell are removed, `SEARCH_PROVIDER=mock`, and each test
  file gets its own fresh PGlite directory `/tmp/pglite-test-XXXX` (removed on exit). `fetch` is disabled unless a test
  installs a handler (`tests/helpers.ts → captureEmails`, or `globalThis.__fetchHandler`).
- module hooks: the `@/` alias, extensionless imports, `.tsx` through TypeScript's transpiler (pages and OG images), and the
  stubs in `tests/stubs/`: `server-only`, `next/headers` (a cookie jar), `next/server` (`after()` queued, run with
  `flushAfter()`), `next/og` (keeps the element tree instead of drawing a PNG) and a recording `stripe` (every call is logged
  and needs a handler; webhook signatures are checked by the real SDK).

Run one file: `node --import ./tests/setup/register.mjs --test tests/unit/stripe-webhook.test.ts`.

## End-to-end smoke: `npm run test:e2e`

`tests/e2e/smoke.mjs` (playwright-core, Chrome at `/usr/bin/google-chrome`, a 390×844 phone): landing → email → scan → results
→ tap Unlock → Stripe's card frame. It never types a card and never pays. Fails on any 5xx from the site.

`SMOKE_BASE` (default `http://localhost:3000`). Against a local build without a real `pk_test_` key, set
`SMOKE_STRIPE_PLACEHOLDER=1`: Stripe refuses a fake key and draws no card fields, so the last step then only checks that
Elements was mounted in the checkout form.

Local server for it (standalone output; `next start` does not work):

```sh
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_placeholder npm run build
cp -R .next/static .next/standalone/.next/static && cp -R public .next/standalone/public
PGLITE_DIR=$(mktemp -d /tmp/pglite-smoke-XXXX) PORT=3100 SEARCH_PROVIDER=mock MOCK_SPEED=4 \
  STRIPE_SECRET_KEY=sk_test_placeholder NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_placeholder node .next/standalone/server.js
SMOKE_BASE=http://localhost:3100 SMOKE_STRIPE_PLACEHOLDER=1 npm run test:e2e
```
