import type { MetadataRoute } from 'next';
import { APP_URL } from '@/lib/config';

export default function sitemap(): MetadataRoute.Sitemap {
  return ['', '/what-does-the-internet-know-about-me', '/check-digital-footprint', '/remove-personal-info-from-google', '/delete-data-brokers', '/privacy', '/terms'].map((p) => ({ url: `${APP_URL}${p}`, changeFrequency: 'weekly' }));
}
