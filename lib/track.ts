import 'server-only';
import { q } from './db';
import { getFlags } from './flags';

/** Server-side event. Every event carries the visitor's A/B flags so funnels can be split by variant. */
export async function track(
  name: string,
  ctx: { visitorId?: string | null; userId?: string | null; scanId?: string | null },
  props: Record<string, unknown> = {},
) {
  try {
    const flags = ctx.visitorId ? getFlags(ctx.visitorId) : null;
    await q('insert into events (visitor_id, user_id, scan_id, name, props, flags) values ($1,$2,$3,$4,$5::jsonb,$6::jsonb)', [
      ctx.visitorId ?? null,
      ctx.userId ?? null,
      ctx.scanId ?? null,
      name.slice(0, 64),
      JSON.stringify(props),
      JSON.stringify(flags),
    ]);
  } catch (e) {
    console.error('[track] failed', e);
  }
}
