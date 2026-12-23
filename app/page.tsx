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
import { ExampleScan } from '@/components/ExampleScan';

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

      <HeroStage
        title={headline}
        sub={sub}
        form={
          <div className="min-w-0">
            <HeroForm hook={adHook} refCode={sp.ref ?? null} intent={intentMatch?.intent} intentParam={intentMatch?.param ?? null} cta={shownIntent?.cta} initialEmail={sp.email?.slice(0, 200)} initialError={scanError} carry={{ fbclid: sp.fbclid, ttclid: sp.ttclid, vs: sp.vs }} />
            <ExampleScan />
          </div>
        }
      >
        <ScanScope order={shownIntent?.scope} />
      </HeroStage>

      <section className="mt-14 grid gap-x-14 gap-y-8 md:mt-24 lg:grid-cols-[1fr_1.45fr]">
        <div>
          <h2 className="display display-section lg:max-w-[12ch]">Page one looks clean. Look what&apos;s still buried.</h2>
        </div>
        <SearchIntercept />
      </section>

      <section className="mt-28 md:mt-44">
        <h2 className="display display-section max-w-[16ch]">What&apos;s actually buried behind your email?</h2>
        <dl className="mt-9 border-b border-line md:mt-14">
          {BURIED.map(([name, line]) => (
            <div key={name} className="grid gap-x-14 gap-y-2 border-t border-line py-6 md:py-8 lg:grid-cols-[1fr_1.45fr] lg:items-baseline">
              <dt className="font-display text-[27px] leading-none md:text-[34px]">{name}</dt>
              <dd className="max-w-[54ch] text-[16px] leading-relaxed text-mute">{line}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mt-28 md:mt-44">
        <h2 className="display display-section mb-9 max-w-[19ch] md:mb-14">Every buried link, photo and record, unredacted.</h2>
        <InsideReport />
      </section>

      <section className="mt-28 md:mt-44">
        <div className="mb-9 grid items-end gap-x-14 gap-y-4 md:mb-14 lg:grid-cols-[1.45fr_1fr]">
          <h2 className="display display-section max-w-[14ch]">Shocked by what turned up?</h2>
          <p className="max-w-[36rem] text-[16px] leading-relaxed text-mute">Wipe the worst of it, and get an email if anything new surfaces. Drag the handle to see the same person before and after.</p>
        </div>
        <BeforeAfter />
      </section>

      <section className="mt-28 md:mt-44">
        <h2 className="display display-section max-w-[18ch]">A deep dig that keeps its own file short.</h2>
        <p className="mt-4 max-w-[36rem] text-[16px] leading-relaxed text-mute">We read what anyone can open, show it to you, and delete free scans after {DATA_RETENTION_DAYS} days.</p>
        <div className="mt-9 border-b border-line md:mt-14">
          {LABEL.map((l) => (
            <div key={l.title} className="grid gap-x-14 gap-y-4 border-t border-line py-7 md:py-9 lg:grid-cols-[1fr_1.45fr]">
              <h3 className="font-display text-[27px] leading-none md:text-[34px]">{l.title}</h3>
              <ul className="grid gap-x-10 gap-y-3 text-[15px] leading-snug text-mute sm:grid-cols-2">
                {l.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-10 grid gap-x-14 md:mt-14 lg:grid-cols-[1fr_1.45fr]">
          <a href="#email" className="btn-primary sm:max-w-[320px] lg:col-start-2">See what&apos;s buried</a>
        </div>
      </section>
      <Footer />
    </>
  );
}
