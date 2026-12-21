import 'server-only';
import { mockProvider } from './mock';
import { webProvider } from './web';
import type { SearchProvider } from './types';

// Register real providers here. SEARCH_PROVIDER picks one (default: web).
const PROVIDERS: Record<string, SearchProvider> = {
  mock: mockProvider,
  web: webProvider, // Tavily → Exa → your own SearXNG → Brave → Bing News (see lib/search/web.ts)
};

export function getSearchProvider(): SearchProvider {
  // Real search by default: it always has a backend, the free ones need no key. The mock only runs with SEARCH_PROVIDER=mock.
  const name = process.env.SEARCH_PROVIDER || 'web';
  const p = PROVIDERS[name];
  if (!p) throw new Error(`Unknown SEARCH_PROVIDER "${name}"`);
  return p;
}

/** Hard rule: never take real money for mock results. Test-mode Stripe keys are fine. */
export function paymentsAllowed(): boolean {
  const live = (process.env.STRIPE_SECRET_KEY || '').startsWith('sk_live_') || (process.env.STRIPE_SECRET_KEY || '').startsWith('rk_live_');
  return !(getSearchProvider().isMock && live);
}

export * from './types';
