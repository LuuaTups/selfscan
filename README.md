# Mirror (working name): self-search funnel

People type their **own** email address, a real scan streams the sources it checks, and they get a teaser, then a paywall, then the unlocked report. Built mobile-first for traffic from TikTok, Instagram and Meta ads.

Stack: Next.js 16 (App Router), TypeScript, Tailwind 4, Stripe (Express Checkout Element + Payment Intents + Subscriptions) and Postgres. In dev, an embedded Postgres runs with no setup.

---

## Deploy to Zone (scan.drealm.ee)

Already set up in the Zone panel: subdomain `scan.drealm.ee` (proxy → port 3100), PM2 app `selfscan`
(`apps/selfscan/ecosystem.config.js`, 512 MB), crontab jobs (recovery every 15 min, daily cleanup + alerts).
Stripe: live webhook → `https://scan.drealm.ee/api/stripe/webhook`, Apple Pay/Google Pay domain registered.

1. Paste your Stripe live keys into `.env.production` (`STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`).
2. `npm run deploy` — builds, uploads over SSH with `~/.ssh/drealm_zone` (same key as the drealm site), checks the
   server's Node version (installs Node 22 with nvm if needed), restarts PM2 and runs a health check.

## Stats and ads

- Stats: `https://scan.drealm.ee/admin?key=<ADMIN_KEY from .env.production>` — funnel, revenue, revenue per scan, by ad angle (`?hook=`), A/B variants, subscriptions, latest payments.
- Behaviour: `https://scan.drealm.ee/admin/analytics` — visits, funnel, ad creatives (`utm_content`), hero intents (`lib/intents.ts`), devices, session timelines. Sign in with `ADMIN_ANALYTICS_KEY` (falls back to `ADMIN_KEY`). Events: `lib/analytics-client.ts` → table `analytics_events`, kept 400 days.
- Ads: Meta + TikTok pixels load after the visitor taps Accept on the cookie bar; ViewContent → InitiateCheckout → AddPaymentInfo → Purchase (+ Lead for emails) are also sent server-side with the same event id. Fill the pixel IDs/tokens in `.env.production`. Ad angles, scripts and the test plan: `ADS.md`.
- Scans are rate-limited (5 per visitor / 12 per IP per hour) so nobody burns your search credits.

## Run it locally (5 minutes)

```bash
npm install
cp .env.example .env.local      # then paste your Stripe TEST keys (sk_test_… / pk_test_…)
npm run dev                     # listens on 0.0.0.0:3000
```

To test on your phone, use the same Wi-Fi and open `http://<your-computer-ip>:3000`. Then go through the flow:

1. Type your email and tap **See what's buried**.
2. Watch the live scan. Add `MOCK_SPEED=5` to `.env.local` if you want it faster.
3. If the address leads to several people, the strongest profile is chosen for you. **Switch profile** at the top of the results changes it.
4. On the teaser, tap **See all N findings** — the paywall opens on top.
5. Pay with test card `4242 4242 4242 4242`, any future date and CVC, and any cardholder name (only older name scans compare it with the searched name).
6. You get the unlock moment, then the one-time deep read offer (with an AI key) and the removal offer (with a data-broker listing), the share card and the account page (one-tap cancel).

On a fresh Stripe **test** account, run `npm run stripe:setup` once: it creates the $0.99/year test price. The app itself never creates prices.

> **Apple Pay and Google Pay only show on HTTPS.** Over `http://192.168…` you get card only. To test wallets, run `npx cloudflared tunnel --url http://localhost:3000` and add the `*.trycloudflare.com` domain in Stripe → Settings → Payment method domains.

---

## 1. Headlines

**Hero.** Set by the `?hook=` query parameter (the part of the ad link after `?`), so the page matches the ad. With no hook, the A/B flag picks one of `default`, `recruiters` and `forgot`.

| `?hook=` | Headline |
|---|---|
| *(none)* | See what the internet still has on you. |
| `recruiters` | Recruiters Google you. See what they see. |
| `dates` | Your date already searched you. Know what they found. |
| `forgot` | The internet never forgets. See what it remembers about you. |
| `brokers` | Data brokers are selling your info. Find out where. |
| `stranger` | What does a stranger learn about you in 30 seconds? |

**Paywall** (flag `paywallHeadline`):
- A: See everything we found about you
- B: Unlock your full internet footprint
- C: You've seen the score. Now see the receipts.
- D: Your report is ready. {records} records on you. (the scan's own compiled record count)

All copy is in `lib/config.ts`.

## 2. How it's organised

```
Funnel: hero → live scan (email capture while waiting) → results with the checkout at the end → pay → report
No sign-up anywhere: the account is created silently at checkout from the payment details.

app/
  page.tsx, HeroForm.tsx            Hero (hook headline). Starting a scan begins the search job immediately
  s/[id]/scan/                      Live scan over Server-Sent Events: real sources, real hits, people sharing the name, email card
  s/[id]/pick/                      "Which one is you?", optional: linked from the results, never a step before them
  s/[id]/results/                   Teaser + Paywall.tsx (checkout in the page) + StickyUnlock.tsx (bar along the bottom)
  s/[id]/report/                    Unlock moment, one-click post-purchase offer, deep read, share card
  s/[id]/pay/                       Redirects to the teaser with the sheet open (old links / emails)
  r/[token]/                        Signed email links — open the scan in any browser (TikTok/IG in-app → Safari/Gmail)
  account/                          Subscriptions, one-tap cancel, delete my data
  api/scans/…                       create (+start scan), choose, stream, contact (email capture), flag (paywall)
  api/checkout/{intent,confirm}     Subscription + settle (refunds)
  api/upsell                        one-time deep read and removal, on the saved card
  api/cron/{recovery,monitor,cleanup}
lib/
  config.ts       brand, hooks, the yearly price, thresholds
  checkout.ts     Stripe flows, auto-refunds, upsells
  retention.ts    pause and discount offers of the cancel flow
  scans.ts        access, entitlements, percentile, precomputed candidate scores
  view.ts         teaser split: 1 visible / 1 half-visible / up to 5 locked (locked text never sent)
  magic.ts        signed email links
```

## Pricing

| What | Price | |
|---|---|---|
| Full report | $0.99/year | One yearly subscription, renews at the same price. Refreshed monthly, email when something new appears |
| AI deep read (optional, inside the report) | $1.99 once | Only offered when an AI key is set. Never changes the subscription |
| Data-broker removal (optional, offered after unlock) | $19.99 once | Only offered when the report has a confirmed data-broker listing. Queued in `removal_requests`, filed by hand |

**First-year offer (`FIRST50` in `lib/config.ts`).** Shown at the checkout 40 seconds after the first look at it (once per scan), and as the last chance on the third look. The buyer taps to apply it; it renews at the flat price.
The server only shows it when it can be charged: the Stripe coupon `FIRST50` exists (once, takes the exact difference off; `npm run stripe:setup` checks it) **and the price is at least Stripe's minimum charge, $0.50** (€0.50 after conversion if the account pays out in EUR).
At $0.59 it clears the USD line. Below it Stripe would collect nothing and add the amount to the next renewal. The coupon must take exactly $0.40 off (`YEARLY.amount - FIRST50.amount`); **with any other amount the offer stays hidden**.

No other coupon, friend price or subscription schedule. A plan or offer sent by an old tab is ignored.

**Abandoned checkout:** 20 minutes after the checkout was opened with nothing bought, one email per scan, only to people who ticked the reminders box. Sent by the recovery cron, so at its 15-minute interval it arrives after 20 to 35 minutes.

The subscription uses one existing Stripe price, `YEARLY` in `lib/config.ts`: looked up by `selfscan_basic_year_099_usd_v3`, then by its price id. The app never creates it.
Checkout refuses to start if that price is not exactly $0.99 USD a year, or if Stripe's invoice total differs from the price on screen.

**Changing the price:** create a new price in Stripe with a new lookup key, then update `YEARLY` in `lib/config.ts` and `scripts/stripe-setup.mjs`.

Existing subscribers keep the plan and price they signed up at (`basic`, `plus`, `plus_year` and the old monthly `removal`: no longer sold, still recognised). New ones are stored as `basic_year`.

Price, renewal date and how to cancel are shown right under the pay button.

**Cancel flow (`app/account/`, `lib/retention.ts`):** why → one offer → confirm, with a one-tap cancel on every step (the checkout terms promise 2 clicks).
Pause: once per subscription, 3 months, `subscriptions.paused_until`; Stripe's billing date moves with `trial_end`, so Stripe shows a paused plan as "trialing". The report stays open, re-scans stop.
50% off for 3 months: monthly plans only, coupon `STAY50`, created on first use. On the yearly plan it could not take effect, so "Other" offers the pause there.

**Payer name:** not checked. Any card or wallet unlocks the report it was bought for.

**Billing emails:** off. The app sends no receipts, renewal notices or failed-card mails, and never passes `receipt_email` to Stripe. Stripe's own customer emails are a dashboard setting (Settings → Customer emails).

## 4. What you plug in before launch

| # | What | Where |
|---|---|---|
| 1 | **Search provider.** Implement `SearchProvider.searchPerson()` (stream `plan`, `source_start`, `source_done`, `candidate`, `finding`, `done`) and register it | `lib/search/index.ts`, then `SEARCH_PROVIDER=…` |
| 2 | Stripe **live** keys | `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` |
| 3 | Stripe webhook → `https://yourdomain/api/stripe/webhook`. Events: `payment_intent.succeeded`, `payment_intent.payment_failed`, `invoice.paid`, `invoice.upcoming`, `invoice.payment_failed`, `customer.subscription.updated`, `customer.subscription.deleted`, `charge.dispute.created`, `radar.early_fraud_warning.created`, `charge.refunded` | `STRIPE_WEBHOOK_SECRET` |
| 4 | Apple Pay / Google Pay domain | Stripe → Settings → Payment method domains → add yourdomain |
| 5 | Test the full payment inside the TikTok and Instagram in-app browsers (card form must appear inline there) | |
| 6 | Company postal address for email footers (US anti-spam law) | `COMPANY_ADDRESS` |
| 7 | Postgres (Neon, Supabase, RDS…) | `DATABASE_URL` |
| 8 | Secrets: generate each with `openssl rand -hex 32` | `SESSION_SECRET`, `CRON_SECRET` |
| 9 | Email sender: Resend with a verified domain, or on Zone simply `SMTP_URL=smtp://localhost:25` (1 email / 5 s, queued; turn on DKIM in My Zone) | `RESEND_API_KEY` or `SMTP_URL`, `EMAIL_FROM` |
| 10 | Claude API key, for a real first impression and the paid deep read (the $1.99 "AI deep read" is only offered when this is set) | `ANTHROPIC_API_KEY` |
| 11 | Crons (already in `vercel.json`): recovery every 15 min, monitor daily, cleanup daily | |
| 12 | **Removal service.** Sold as a one-time offer after unlock. Every purchase queues rows in `removal_requests`; someone has to file them and set `status` | – |
| 13 | Brand name, support email, currency | `NEXT_PUBLIC_BRAND_NAME`, `SUPPORT_EMAIL`, `CURRENCY` |
| 14 | Operator details in footer / terms (registry code, address; footer shows only the short location) | `NEXT_PUBLIC_COMPANY_NAME`, `NEXT_PUBLIC_COMPANY_REG_CODE`, `NEXT_PUBLIC_COMPANY_ADDRESS`, `NEXT_PUBLIC_COMPANY_LOCATION` |
| 15 | Cookie banner: `all` (everyone) or `eu` (Europe only; elsewhere on with opt-out + GPC) | `NEXT_PUBLIC_CONSENT_MODE` |
| 16 | Domain verification meta tags for Meta / Google | `NEXT_PUBLIC_SITE_VERIFICATION` |
| 17 | Stripe dashboard: Billing → "Upcoming renewal events" = 7 days; Radar → block CVC / postal-code failures | — |
| 18 | Search credits: Tavily pay-as-you-go (an email scan is 8–10 searches, so the free 1,000 credits cover about 100; each paid unlock adds a deep scan of up to ~50 credits) and/or `EXA_API_KEY` as overflow | `TAVILY_API_KEY`, `EXA_API_KEY` |
| 19 | Have a lawyer check `/privacy`, `/terms` and the footer for the countries you sell in | |

**Hosting note.** Scans run as a background job inside the Node process (`lib/scanjob.ts`). That suits a long-running server such as Railway, Fly or a VPS. On serverless hosting like Vercel, move `run()` into a queue worker (Inngest, Trigger.dev, QStash); the stream endpoint already only reads the database, so nothing else changes.
