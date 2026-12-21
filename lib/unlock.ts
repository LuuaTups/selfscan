/** The way to the checkout at the end of the results. Plain module: shared by the checkout and everything that leads to it. */
export const CHECKOUT_ID = 'unlock-dossier';
/** The payment form inside it: where every unlock tap lands, so the card fields and the pay button are on screen without another scroll. */
export const FORM_ID = 'checkout-form';

/** Any "unlock" tap. The checkout answers it (Paywall.tsx): loads the payment form, names the item and scrolls to the form. */
export const OPEN_EVENT = 'open-paywall';
export type OpenDetail = { label?: string; from?: string; /** the sender has already reported this tap */ tracked?: boolean };

/** True when the checkout took it. */
export const openCheckout = (detail: OpenDetail) => !window.dispatchEvent(new CustomEvent<OpenDetail>(OPEN_EVENT, { detail, cancelable: true }));

/**
 * Every unlock control is a real link to the checkout. With our JavaScript running the checkout handles the tap; before that,
 * or without it, the browser follows the link. So there is never a dead tap.
 */
export function followToCheckout(e: { preventDefault: () => void }, detail: OpenDetail) {
  if (openCheckout(detail)) e.preventDefault();
}
