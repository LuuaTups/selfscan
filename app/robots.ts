import type { MetadataRoute } from 'next';
import { APP_URL } from '@/lib/config';

export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: '*', allow: ['/', '/what-does-the-internet-know-about-me', '/check-digital-footprint', '/remove-personal-info-from-google', '/delete-data-brokers', '/privacy', '/terms'], disallow: ['/s/', '/admin', '/api/', '/account', '/r/'] }], sitemap: `${APP_URL}/sitemap.xml` };
}
