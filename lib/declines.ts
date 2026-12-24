// Turns a failed payment into one plain sentence about what to do next.

export type PaymentFailure = {
  message: string;
  code: string | null;
  /** The card or bank said no, so another payment method is worth offering. */
  offerOther: boolean;
  /** This card won't go through as typed (declined, no funds, expired, wrong number…): a clean, empty card form is the way forward. */
  newCard: boolean;
};

/** Failures where typing a different card is the fix. Temporary bank problems and wrong CVC/ZIP are left out: those are fixed in place. */
const NEW_CARD = new Set([
  'card_declined', 'generic_decline', 'do_not_honor', 'insufficient_funds', 'expired_card', 'incorrect_number', 'invalid_number',
  'card_not_supported', 'currency_not_supported', 'card_velocity_exceeded', 'withdrawal_count_limit_exceeded', 'lost_card', 'stolen_card',
  'pickup_card', 'restricted_card', 'transaction_not_allowed', 'not_permitted', 'invalid_account', 'new_account_information_available',
  'security_violation', 'service_not_allowed', 'stop_payment_order', 'revocation_of_authorization', 'revocation_of_all_authorizations',
  'no_action_taken', 'fraudulent', 'merchant_blacklist', 'payment_intent_authentication_failure', 'authentication_required',
]);

const ADVICE: Record<string, string> = {
  insufficient_funds: 'This card doesn’t have enough funds right now. Try another card.',
  incorrect_number: 'That card number doesn’t look right. Check it and try again.',
  invalid_number: 'That card number doesn’t look right. Check it and try again.',
  incorrect_cvc: 'The security code (CVC) is wrong. Check it and try again.',
  invalid_cvc: 'The security code (CVC) is wrong. Check it and try again.',
  expired_card: 'This card has expired. Check the date or use another card.',
  invalid_expiry_month: 'The expiry date doesn’t look right. Check it and try again.',
  invalid_expiry_year: 'The expiry date doesn’t look right. Check it and try again.',
  incorrect_zip: 'The postal code doesn’t match this card. Check it and try again.',
  authentication_required: 'Your bank needs to verify this payment. Try again and approve it, or use another card.',
  payment_intent_authentication_failure: 'Your bank’s verification didn’t complete. Try again, or use another card.',
  card_not_supported: 'This card doesn’t support this kind of payment. Try another card.',
  currency_not_supported: 'This card can’t pay in this currency. Try another card.',
  card_velocity_exceeded: 'This card has reached its limit. Try another card.',
  withdrawal_count_limit_exceeded: 'This card has reached its limit. Try another card.',
  processing_error: 'Your bank had a temporary problem. Wait a moment and try again.',
  issuer_not_available: 'Your bank can’t be reached right now. Try again in a moment, or use another card.',
  try_again_later: 'Your bank can’t be reached right now. Try again in a moment, or use another card.',
};
const DECLINED = 'Your bank declined this card. Try another card, or approve the payment in your banking app and try again.';

const str = (v: unknown) => (typeof v === 'string' && v ? v : null);

/** Accepts a Stripe.js error or a plain Error (our own API messages pass through unchanged). */
export function paymentFailure(e: unknown): PaymentFailure {
  const { code: rawCode, decline_code, type, message } = (typeof e === 'object' && e !== null ? e : {}) as Record<string, unknown>;
  const code = str(decline_code) ?? str(rawCode);
  const advice = ADVICE[str(decline_code) ?? ''] ?? ADVICE[str(rawCode) ?? ''];
  // Every unlisted bank reason (do_not_honor, generic_decline, lost_card …) reads the same on purpose.
  const newCard = type === 'card_error' ? !['incorrect_cvc', 'invalid_cvc', 'incorrect_zip', 'processing_error'].includes(code ?? '') : NEW_CARD.has(code ?? '');
  if (advice || type === 'card_error') return { message: advice ?? DECLINED, code, offerOther: type !== 'validation_error', newCard };
  return { message: str(message) ?? 'The payment didn’t go through. Try again.', code, offerOther: false, newCard };
}
