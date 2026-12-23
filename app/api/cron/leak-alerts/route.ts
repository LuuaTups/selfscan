import { NextResponse } from 'next/server';
import { cronAuthorized } from '@/lib/cron';
import { runLeakAlerts } from '@/lib/leak-alerts';

// Free leak alerts: run daily by scripts/cron.sh. Each address is checked once a week, a few per run (lib/leak-alerts.ts).
export async function GET(req: Request) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  return NextResponse.json(await runLeakAlerts());
}
