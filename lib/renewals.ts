import 'server-only';

/**
 * Off on purpose: the app sends no billing emails to customers (no receipts, renewal notices or failed-card mails).
 * Still called by the daily monitor cron, so its response keeps the same shape. The template is renewalEmail() in lib/email.ts.
 */
export async function annualRenewalNotices(): Promise<number> {
  return 0;
}
