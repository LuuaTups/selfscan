import 'server-only';
import { BRAND, SUPPORT_EMAIL } from './config';
import { sendEmail } from './email';

// Emails the operator when something needs a human (e.g. search credits ran out). At most once an hour per kind.
const g = globalThis as unknown as { __alerts?: Map<string, number> };
const last = (g.__alerts ??= new Map());

export async function adminAlert(kind: string, text: string) {
  if ((last.get(kind) ?? 0) > Date.now() - 3_600_000) return;
  last.set(kind, Date.now());
  console.error(`[alert] ${kind}: ${text}`);
  await sendEmail(SUPPORT_EMAIL, `[${BRAND}] ${kind}`, `<p>${text}</p>`).catch(() => false);
}
