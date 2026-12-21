// The one rule for what counts as a photo. Applied when the search returns images and again every time stored ones are read
// (lib/scans.ts → parseImages), so scans from before a rule was added follow it too.

/** Set by our own check (lib/search/signals.ts): Gravatar confirmed that someone uploaded this picture. */
const UPLOADED = '#uploaded';
export const markUploaded = (url: string) => `${url.split('#')[0]}${UPLOADED}`;

const NOT_A_PHOTO_FILE = /\.(gif|svgz?|ico|cur|bmp)$/i;
/** File and folder names of interface graphics, default avatars and trackers. Underscores count as dashes. */
const JUNK_PATH =
  /favicon|sprite|logo|placeholder|spacer|tracking|identicon|monsterid|wavatar|robohash|apple-touch|emoji|\bicons?\d*\b|\bbadges?\b|\bbeacon\b|default-?(avatar|profile|image|user|pic)|(avatar|profile|image|user)-?default|no-?(avatar|image|photo)\b|(^|[^0-9])1x1([^0-9]|$)|(^|[/-])(blank|clear|transparent|pixel|s)\.[a-z]+$|\/(blank|pixel)(\/|$)/i;
/** Hosts that only serve icons, generated avatars, interface files or trackers. */
const JUNK_HOST =
  /(^|\.)(news\.ycombinator\.com|icons\.duckduckgo\.com|shields\.io|ui-avatars\.com|dicebear\.com|robohash\.org|libravatar\.org|redditstatic\.com|abs\.twimg\.com|s\.pinimg\.com|static\.licdn\.com|github\.githubassets\.com|google-analytics\.com|googletagmanager\.com|doubleclick\.net|scorecardresearch\.com|quantserve\.com|pixel\.wp\.com|stats\.wp\.com)$|^(pixel|track|tracker|tracking|beacon)\./i;
/** Files that ship with a site's own interface or theme, and drawn maps. */
const SITE_FILE = /\/rsrc\.php(\/|$)|\/_next\/static\/|\/static\/media\/|\/wp-(content\/(themes|plugins)|includes)\/|\/images\/name\.[a-z]+$|\/(img|images|assets)\/(icons?|ui|bg|backgrounds?)\/|\/staticmap(\/|$)/i;
const MAP_HOST = /^(maps|khms?\d*|mts?\d*)\.(googleapis|gstatic|google)\.com$/i;
/** File names of page backgrounds. Underscores count as dashes. */
const BACKGROUND = /^bg[-.\d]|-bg\d*[-.]|(^|-)backgrounds?([-.\d]|$)/i;
/** File names of stand-in people: a silhouette, or nothing but generic words ("female.5d57058e.jpg", "avatar-male-2.png"). "male-maldives.jpg" is a photo. */
const STAND_IN = /silhouette|(person|people|user|profile|avatar|photo|image)-?placeholder|avatar-?default/i;
const GENERIC_WORD = /^(female|male|man|woman|person|user|profile|avatar|default|generic|unknown|anonymous|img|image|photo|pic|picture|illustration|small|medium|large|\d+|\d+x\d+|(?=[a-z]*\d)[0-9a-f]{6,})$/i;
const standIn = (file: string) => {
  const words = file.replace(/\.[a-z]+$/i, '').split(/[-.]+/).filter(Boolean);
  return STAND_IN.test(file) || (words.some((w) => /^(fe)?male$/i.test(w)) && words.every((w) => GENERIC_WORD.test(w)));
};
/** People-search sites: what they serve is their own artwork, unless the address says it is somebody's photo. */
const BROKER_HOST = /(^|\.)(spokeo|truepeoplesearch|fastpeoplesearch|beenverified|radaris|whitepages|intelius|peoplefinders|mylife|instantcheckmate|truthfinder|ussearch|zabasearch|peekyou)\.(com|net)$/i;
const BROKER_PHOTO = /\/((user|profile|people|person|member)-?)?(photos?|pictures?|avatars?|uploads?)\//i;
/** Where people's own uploads are kept. File names there are theirs or random, so the background and stand-in names say nothing. */
const UPLOAD_HOST = /^(pbs\.twimg\.com|media\.licdn\.com|i\.imgur\.com|scontent[^.]*\..*(fbcdn\.net|cdninstagram\.com)|(live|farm\d+)\.static\.?flickr\.com|i\.pinimg\.com)$/i;
/** Twitter's own thumbnails of an avatar: 24, 48 and 73 pixels. */
const TWITTER_THUMB = /_(mini|normal|bigger)\.[a-z]+$/i;
const SIZE_PARAMS = ['w', 'h', 's', 'width', 'height', 'size', 'sz'];
/** Fewer pixels than this, wide or high, and it is an icon, not a photo. */
const MIN_SIDE = 100;
/** Longer than this against its short side, and it is a banner or a divider. Twitter's profile banners are 3:1. */
const MAX_RATIO = 3.5;

/** The same rule once an image has loaded and its real size is known (components/RemoteImage.tsx). */
export const photoSized = (width: number, height: number) => Math.min(width, height) >= MIN_SIDE && Math.max(width, height) <= MAX_RATIO * Math.min(width, height);

/** The address of a real photo, tidied, or null for anything that is not one. Takes "url" or { url }. */
export function photoUrl(v: unknown): string | null {
  const raw = typeof v === 'string' ? v : v && typeof v === 'object' && 'url' in v ? (v as { url: unknown }).url : null;
  if (typeof raw !== 'string' || raw.length > 1500) return null;
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || !u.hostname.includes('.') || u.username || u.password) return null;
  const uploaded = u.hash === UPLOADED;
  u.hash = '';

  // Without an upload Gravatar answers with a generated pattern or a grey figure, also through image proxies (i0.wp.com/secure.gravatar.com/…).
  let address = u.href;
  try {
    address = decodeURIComponent(u.href);
  } catch {}
  if (/gravatar\.com\/avatar/i.test(address)) return uploaded && /(^|\.)gravatar\.com$/i.test(u.hostname) ? markUploaded(u.href) : null;

  const path = u.pathname.replace(/_/g, '-');
  const file = path.slice(path.lastIndexOf('/') + 1);
  if (MAP_HOST.test(u.hostname) || SITE_FILE.test(u.pathname)) return null;
  if (BROKER_HOST.test(u.hostname) && !BROKER_PHOTO.test(path)) return null;
  if (!UPLOAD_HOST.test(u.hostname) && (BACKGROUND.test(file) || standIn(file))) return null;
  if (u.hostname === 'pbs.twimg.com' && TWITTER_THUMB.test(u.pathname)) return null;
  if (JUNK_HOST.test(u.hostname) || NOT_A_PHOTO_FILE.test(u.pathname) || JUNK_PATH.test(path)) return null;
  if (/^(gif|svg|ico)$/i.test(u.searchParams.get('format') ?? u.searchParams.get('fm') ?? '')) return null;
  // An image proxy: what it wraps has to be a photo as well.
  const inner = u.searchParams.get('url') ?? u.searchParams.get('src');
  if (inner && /^(https?:\/)?\//i.test(inner) && !photoUrl((/^\/(?!\/)/.test(inner) ? u.origin + inner : inner.replace(/^\/\//, 'https://')).replace(/^http:/i, 'https:'))) return null;
  if (SIZE_PARAMS.some((k) => /^\d{1,4}$/.test(u.searchParams.get(k) ?? '') && Number(u.searchParams.get(k)) < MIN_SIDE && Number(u.searchParams.get(k)) > 0)) return null;
  const box = /(?:^|[^0-9a-z])(\d{1,4})x(\d{1,4})(?:[^0-9a-z]|$)/i.exec(u.pathname);
  if (box && Number(box[1]) > 0 && Number(box[1]) < MIN_SIDE && Number(box[2]) < MIN_SIDE) return null;
  const google = /=s(\d{1,4})(-|$)/.exec(u.pathname);
  if (google && Number(google[1]) < MIN_SIDE) return null;
  return u.href;
}

/** A list of images as real photos only, each once. */
export const realPhotos = (list: unknown): string[] => (Array.isArray(list) ? [...new Set(list.map(photoUrl).filter((u): u is string => !!u))] : []);
