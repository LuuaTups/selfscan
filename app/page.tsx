import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createScan } from '@/lib/createscan';
import { clientIp } from '@/lib/ratelimit';
import { DATA_RETENTION_DAYS, HOOKS } from '@/lib/config';
import { getSearchProvider } from '@/lib/search';
import { resolveIntentParam } from '@/lib/intents';
import { HeroForm } from './HeroForm';
import { Footer } from '@/components/Footer';
import { MockBadge, TrackView } from '@/components/ui';
import { HeroStage } from '@/components/HeroStage';
import { ScanScope } from '@/components/ScanScope';
import { SearchIntercept } from '@/components/SearchIntercept';
import { BeforeAfter } from '@/components/BeforeAfter';
import { InsideReport } from '@/components/InsideReport';

/** What a visitor without an ad angle sees. The ad headlines (?hook=) live in lib/config.ts. */
const DISCOVERY_HEADLINE = 'See what the internet still has on you.';
const DISCOVERY_SUB = 'Forgotten posts, archived pages, cached photos, exposed records. Open to anyone who searches you.';

const BURIED = [
  ['Your forgotten past', 'Old comments, the page you deleted, the bio you cringe at. Archives keep their own copies.'],
  ['Photos and handles', 'The handle in your email can link the apps you forgot, and the pictures you left on them.'],
  ['Records and links', 'People-search sites file addresses, relatives and phone history under a name, for anyone to look up.'],
] as const;

const LABEL = [
  {
    title: 'What we dig up',
    items: ['Deleted pages and old bios saved by the Wayback Machine', 'Old usernames, posts and accounts you forgot', 'Photos, news and mentions that trace back to you', 'People-search records on sites such as Spokeo, Whitepages and Radaris'],
  },
  {
    title: 'What we never store',
    items: ['Your card number: Stripe handles payment', 'Passwords: we never ask for one', 'Phone numbers, emails and street addresses in results: hidden before anything is saved', `Free scans older than ${DATA_RETENTION_DAYS} days`],
  },
  {
    title: 'Zero-login deep scan',
    items: ['You type your email, nothing else is required', 'We only read pages anyone can open', 'We never log in to your inbox or accounts', 'For your own email address only'],
  },
];

const SCAN_ERRORS: Record<string, string> = {
  email: 'That email doesn’t look right. Check it and try again.',
  limit: 'Too many scans in a short time. Try again in an hour.',
};

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // A parameter that is there twice (?email=a&email=b) counts once.
  const sp: Record<string, string | undefined> = Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  // The page repeats the ad's promise: a friend's ?vs= first, then ?hook=, then ?intent=. Everyone else gets the discovery headline.
  const adHook = sp.hook && HOOKS[sp.hook] ? sp.hook : null;
  const intentMatch = resolveIntentParam(sp.intent);

  // /?email=…: the form as a browser without our JavaScript used to send it, or a link that carries the address.
  // The scan starts here and they go straight to it. With scan_error it was tried already: show why instead of trying again.
  let scanError = sp.scan_error ? (SCAN_ERRORS[sp.scan_error] ?? null) : null;
  if (sp.email && !scanError) {
    const r = await createScan(
      { email: sp.email, hook: adHook, ref: sp.ref, intent: intentMatch?.intent, intentParam: intentMatch?.param, fbclid: sp.fbclid, ttclid: sp.ttclid, vs: sp.vs },
      clientIp({ headers: await headers() }),
      true,
    );
    if ('id' in r) redirect(`/s/${r.id}/scan`);
    scanError = SCAN_ERRORS[r.status === 429 ? 'limit' : 'email'];
  }

  // Friend's "beat my score" link: /?ref=CODE&vs=82
  const vs = sp.vs ? Number(sp.vs) : NaN;
  const friend = Number.isInteger(vs) && vs >= 0 && vs <= 100;
  /** The intent speaks only when its headline is the one on the page. */
  const shownIntent = friend || adHook ? null : intentMatch;
  const { headline, sub } =
    friend
      ? { headline: `Your friend scored ${vs}/100. Can you hide better?`, sub: DISCOVERY_SUB }
      : adHook
        ? { headline: HOOKS[adHook].headline, sub: DISCOVERY_SUB }
        : (intentMatch ?? { headline: DISCOVERY_HEADLINE, sub: DISCOVERY_SUB });

  return (
    <>
      {getSearchProvider().isMock && <MockBadge />}
      <TrackView screen="hero" props={{ hook: adHook ?? 'discovery', intent: intentMatch?.param ?? 'default' }} />

      <HeroStage>
        <h1 className={`display ${headline.length > 56 ? 'display-hero-long max-w-[22ch]' : 'display-hero max-w-[17ch] max-sm:text-[clamp(1.875rem,9.4vw,2.6rem)]'}`}>
          {headline}
        </h1>
        <p className="mt-4 max-w-[46rem] text-[16px] leading-relaxed text-mute text-pretty md:mt-6 md:text-[18px]">{sub}</p>
        <HeroForm hook={adHook} refCode={sp.ref ?? null} intent={intentMatch?.intent} intentParam={intentMatch?.param ?? null} cta={shownIntent?.cta} initialEmail={sp.email?.slice(0, 200)} initialError={scanError} carry={{ fbclid: sp.fbclid, ttclid: sp.ttclid, vs: sp.vs }} />
        <ScanScope order={shownIntent?.scope} />
      </HeroStage>

      <section className="mx-auto mt-16 max-w-[780px] md:mt-20">
        <h2 className="display display-section mb-9 text-center md:mb-12">Page one looks clean. Look what&apos;s still buried.</h2>
        <SearchIntercept />
      </section>

      <section className="mt-28 md:mt-40">
        <h2 className="display display-section max-w-[14ch]">What&apos;s actually buried behind your email?</h2>
        <dl className="mt-10 border-b border-line md:mt-14">
          {BURIED.map(([name, line]) => (
            <div key={name} className="grid gap-x-14 gap-y-2 border-t border-line py-6 md:grid-cols-[1fr_1.45fr] md:items-baseline md:py-8">
              <dt className="text-[22px] font-medium leading-tight tracking-tight md:text-[28px]">{name}</dt>
              <dd className="max-w-[52ch] text-[16px] leading-relaxed text-mute">{line}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mt-28 md:mt-40">
        <h2 className="display display-section mb-10 max-w-[19ch] md:mb-14">Every buried link, photo, and record — unredacted.</h2>
        <InsideReport />
      </section>

      <section className="mt-28 md:mt-40">
        <div className="mb-9 grid items-end gap-4 md:mb-12 lg:grid-cols-[1.45fr_1fr] lg:gap-14">
          <h2 className="display display-section max-w-[14ch]">Shocked by what turned up?</h2>
          <p className="max-w-[34rem] text-[16px] leading-relaxed text-mute">Wipe the worst of it — and get pinged if anything new surfaces. Drag the handle to see the same person before and after.</p>
        </div>
        <BeforeAfter />
      </section>

      <section className="mt-28 md:mt-40">
        <div className="grid items-end gap-4 lg:grid-cols-[1.45fr_1fr] lg:gap-14">
          <h2 className="display display-section max-w-[17ch]">A deep dig that keeps its own file short.</h2>
          <p className="max-w-[34rem] text-[16px] leading-relaxed text-mute">We read what anyone can open, show it to you, and delete free scans after {DATA_RETENTION_DAYS} days.</p>
        </div>
        <div className="mt-12 grid gap-x-10 gap-y-12 md:mt-16 md:grid-cols-3">
          {LABEL.map((l) => (
            <div key={l.title} className="hairline-t pt-5">
              <h3 className="text-[20px] font-medium leading-tight tracking-tight">{l.title}</h3>
              <ul className="mt-5 max-w-[34ch] space-y-3 text-[15px] leading-snug text-mute">
                {l.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="hairline-t mt-14 pt-10 md:mt-20 md:pt-14">
          <a href="#email" className="btn-primary mx-auto max-w-[340px]">See what&apos;s buried</a>
        </div>
      </section>
      <Footer />
    </>
  );
}
