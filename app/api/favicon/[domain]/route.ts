// Source favicons for <Favicon> (components/ui.tsx), fetched here instead of in the browser: DuckDuckGo answers 404 for
// sites it has no icon for (nuwber.com), and that 404 lands in every visitor's console. This always answers 200: the real
// icon when there is one, else a plain letter mark in the page's own colours. Only DuckDuckGo is ever fetched, for a bare
// host name, so nothing else can be reached through it.

const HOST = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
/** A day in the browser, a week at the edge: icons hardly ever change. */
const CACHE = 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800';
const TIMEOUT_MS = 4000;
/** Bigger than any real favicon: a response this large isn't one. */
const MAX_BYTES = 200_000;
const IMAGE = /^image\/(x-icon|vnd\.microsoft\.icon|png|gif|jpeg|webp|svg\+xml)$/;

function letter(domain: string) {
  const ch = (domain.replace(/^www\./, '')[0] ?? '?').toUpperCase().replace(/[^A-Z0-9]/, '?');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="3" fill="#1c1f27"/><text x="16" y="21.5" text-anchor="middle" font-family="system-ui,sans-serif" font-size="17" font-weight="600" fill="#c6cad3">${ch}</text></svg>`;
  return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': CACHE, 'X-Content-Type-Options': 'nosniff' } });
}

export async function GET(_req: Request, ctx: { params: Promise<{ domain: string }> }) {
  const raw = decodeURIComponent((await ctx.params).domain).toLowerCase().replace(/\.ico$/, '');
  if (!HOST.test(raw)) return letter(raw);
  try {
    const r = await fetch(`https://icons.duckduckgo.com/ip3/${raw}.ico`, { signal: AbortSignal.timeout(TIMEOUT_MS), next: { revalidate: 604800 } });
    const type = (r.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    if (!r.ok || !IMAGE.test(type) || type === 'image/svg+xml') return letter(raw); // an svg from elsewhere could carry script
    const body = await r.arrayBuffer();
    if (!body.byteLength || body.byteLength > MAX_BYTES) return letter(raw);
    return new Response(body, { headers: { 'Content-Type': type, 'Cache-Control': CACHE, 'X-Content-Type-Options': 'nosniff' } });
  } catch {
    return letter(raw);
  }
}
