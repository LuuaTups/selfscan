import type { MetadataRoute } from 'next';
import { APP_URL } from '@/lib/config';

const PUBLIC = ['/', '/what-does-the-internet-know-about-me', '/check-digital-footprint', '/remove-personal-info-from-google', '/delete-data-brokers', '/remove-from-spokeo', '/remove-from-whitepages', '/remove-from-beenverified', '/remove-from-fastpeoplesearch', '/remove-from-radaris', '/remove-from-mylife', '/incogni-vs-deleteme', '/privacy', '/terms'];
const PRIVATE = ['/s/', '/admin', '/api/', '/account', '/r/'];

// Link-preview bots that obey robots.txt (Twitterbot does) must reach /score/<token> and its opengraph-image, or shared links
// show no card. A bot named in its own group ignores the * group, so it gets the same private paths. Search engines stay out of
// /score/, and the page itself says noindex.
const PREVIEW_BOTS = ['Twitterbot', 'facebookexternalhit', 'LinkedInBot', 'Slackbot', 'Discordbot', 'WhatsApp', 'TelegramBot'];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: '*', allow: PUBLIC, disallow: [...PRIVATE, '/score/'] },
      { userAgent: PREVIEW_BOTS, allow: [...PUBLIC, '/score/'], disallow: PRIVATE },
    ],
    sitemap: `${APP_URL}/sitemap.xml`,
  };
}
