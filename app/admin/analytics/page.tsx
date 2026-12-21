import { cookies } from 'next/headers';
import { ANALYTICS_COOKIE, analyticsConfigured, validCookie, validKey } from '@/lib/analytics-auth';
import { AnalyticsDashboard } from './AnalyticsDashboard';
import { LoginForm } from './LoginForm';

export const metadata = { title: 'Analytics', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

// Behaviour and funnel dashboard. Sign in with ADMIN_ANALYTICS_KEY (or ADMIN_KEY), or open /admin/analytics?key=…
export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { key } = await searchParams;
  const linkKey = typeof key === 'string' && validKey(key) ? key : null;
  if (linkKey || validCookie((await cookies()).get(ANALYTICS_COOKIE)?.value)) return <AnalyticsDashboard linkKey={linkKey} />;
  return <LoginForm configured={analyticsConfigured()} />;
}
