import type { MetadataRoute } from 'next';
import { APP_URL } from '@/lib/config';

export default function sitemap(): MetadataRoute.Sitemap {
  return ['', '/what-does-the-internet-know-about-me', '/privacy', '/terms'].map((p) => ({ url: `${APP_URL}${p}`, changeFrequency: 'weekly' }));
}
