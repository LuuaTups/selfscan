// The subscription terms shown next to every pay button (clickwrap). Built by this one function in the browser
// and on the server, so the consent record stored with a purchase is word for word what the buyer saw.
import { FIRST50, REFUND_DAYS, YEARLY, YEARLY_PRICE, money } from './config';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** One year after `from`. Feb 29 clamps like Stripe's billing dates: → Feb 28. */
export function renewalDate(from: Date): Date {
  const d = new Date(from.getFullYear() + 1, from.getMonth(), from.getDate());
  if (d.getMonth() !== from.getMonth()) d.setDate(0);
  return d;
}

/**
 * The box a buyer ticks before paying (never pre-ticked): the report opens at once, so the EU's 14-day right of withdrawal ends.
 * Stored word for word with the purchase. The refund guarantee is separate and stays.
 */
export const WITHDRAWAL_WAIVER = 'I want instant access and accept losing my 14-day right of withdrawal';

/** What is charged today and at every renewal: the same price. */
export const PRICE_LINE = `${YEARLY_PRICE}, renews yearly at ${YEARLY_PRICE} until you cancel`;

/** The same with the first-year offer (FIRST50). */
export const INTRO_PRICE_LINE = `${money(FIRST50.amount, YEARLY.currency)} for the first year, then renews yearly at ${YEARLY_PRICE} until you cancel`;

export function renewalTerms(t: { renewsOn: Date; descriptor: string; /** bought with the first-year offer */ intro?: boolean }): string {
  const date = `${MONTHS[t.renewsOn.getMonth()]} ${t.renewsOn.getDate()}, ${t.renewsOn.getFullYear()}`;
  const today = money(t.intro ? FIRST50.amount : YEARLY.amount, YEARLY.currency);
  return `${t.intro ? INTRO_PRICE_LINE : PRICE_LINE}. By paying you start this yearly subscription: ${today} today, next renewal ${date}${t.intro ? ` at ${money(YEARLY.amount, YEARLY.currency)}` : ''}. Cancel in 2 clicks anytime · ${REFUND_DAYS}-day 1-tap refund. Appears on your statement as ${t.descriptor}.`;
}
