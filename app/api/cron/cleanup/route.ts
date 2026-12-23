import { NextResponse } from 'next/server';
import { q } from '@/lib/db';
import { cronAuthorized } from '@/lib/cron';
import { DATA_RETENTION_DAYS } from '@/lib/config';

// "Your search is private and deleted after 30 days." Run daily.
// Scans of people with an active subscription are kept while it runs (that's what they pay for).
export async function GET(req: Request) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const deleted = await q(
    `delete from scans s where s.created_at < now() - ($1 || ' days')::interval
       and not exists (select 1 from subscriptions x where x.user_id = s.user_id and x.status in ('active','trialing','past_due'))
     returning id`,
    [String(DATA_RETENTION_DAYS)],
  );
  await q(`delete from events where created_at < now() - interval '400 days'`);
  await q(`delete from analytics_events where created_at < now() - interval '400 days'`);
  // Leak-alert sign-ups are deleted 30 days after an unsubscribe (until then the row is the record of it). Never mailed meanwhile;
  // signing up again later is new consent.
  const optouts = await q(`delete from leak_alert_optins where unsubscribed_at < now() - ($1 || ' days')::interval returning id`, [String(DATA_RETENTION_DAYS)]);
  return NextResponse.json({ deleted: deleted.length, leak_alert_optouts: optouts.length });
}
