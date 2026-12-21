// The subscription terms shown next to every pay button (clickwrap). Built by this one function in the browser
// and on the server, so the consent record stored with a purchase is word for word what the buyer saw.
import { REFUND_DAYS, YEARLY, YEARLY_PRICE, money } from './config';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** One year after `from`. Feb 29 clamps like Stripe's billing dates: → Feb 28. */
export function renewalDate(from: Date): Date {
  const d = new Date(from.getFullYear() + 1, from.getMonth(), from.getDate());
  if (d.getMonth() !== from.getMonth()) d.setDate(0);
  return d;
}

/** What is charged today and at every renewal: the same price. */
export const PRICE_LINE = `${YEARLY_PRICE}, renews yearly at ${YEARLY_PRICE} until you cancel`;

export function renewalTerms(t: { renewsOn: Date; descriptor: string }): string {
  const date = `${MONTHS[t.renewsOn.getMonth()]} ${t.renewsOn.getDate()}, ${t.renewsOn.getFullYear()}`;
  return `${PRICE_LINE}. By paying you start this yearly subscription: ${money(YEARLY.amount, YEARLY.currency)} today, next renewal ${date}. Cancel in 2 clicks anytime · ${REFUND_DAYS}-day 1-tap refund. Appears on your statement as ${t.descriptor}.`;
}
