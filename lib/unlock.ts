/** The way to the checkout at the end of the results. Plain module: shared by the checkout and everything that leads to it. */
export const CHECKOUT_ID = 'unlock-dossier';
/** The payment form inside it: where every unlock tap lands, so the card fields and the pay button are on screen without another scroll. */
export const FORM_ID = 'checkout-form';
/**
 * The pay step inside it: the consent box, the card fields and the pay button, one screen tall on a 390x844 phone. An unlock
 * tap scrolls here (past the order summary and extras), so the card form is in view at once.
 */
export const PAY_STEP_ID = 'checkout-pay';
/** The card fields, watched for unlock_to_form (tap → fields ready and on screen). */
export const CARD_FIELDS_ID = 'checkout-card-fields';

/** Any "unlock" tap. The checkout answers it (Paywall.tsx): loads the payment form, names the item and scrolls to the form. */
export const OPEN_EVENT = 'open-paywall';
export type OpenDetail = {
  label?: string;
  from?: string;
  /** the sender has already reported this tap */
  tracked?: boolean;
  /** they tapped the first-year offer itself (ExitIntent.tsx): applied only when the checkout really has it */
  applyOffer?: boolean;
};

/** ExitIntent.tsx → Paywall.tsx: the leave reminder is on screen (detail: its trigger). The checkout may ask whether the first-year offer is open. */
export const EXIT_EVENT = 'mirror-exit-intent';
/** Paywall.tsx → ExitIntent.tsx: the server confirmed the first-year offer for this scan, so the reminder may name it. */
export const OFFER_EVENT = 'mirror-offer-open';

/** The leave reminder and the checkout's own offer sheet share one "already shown" mark, so they never stack. Per tab session. */
const EXIT_SHOWN_KEY = 'mirror_exit_shown';
let exitShownHere = false;
export function exitShown(): boolean {
  if (exitShownHere) return true;
  try {
    return sessionStorage.getItem(EXIT_SHOWN_KEY) === '1';
  } catch {
    return false;
  }
}
export function markExitShown() {
  exitShownHere = true;
  try {
    sessionStorage.setItem(EXIT_SHOWN_KEY, '1');
  } catch {}
}

/** True when the checkout took it. */
export const openCheckout = (detail: OpenDetail) => !window.dispatchEvent(new CustomEvent<OpenDetail>(OPEN_EVENT, { detail, cancelable: true }));

/**
 * Every unlock control is a real link to the checkout. With our JavaScript running the checkout handles the tap; before that,
 * or without it, the browser follows the link. So there is never a dead tap.
 */
export function followToCheckout(e: { preventDefault: () => void }, detail: OpenDetail) {
  if (openCheckout(detail)) e.preventDefault();
}

/** A wallet sheet, a bank check or a running payment. Nothing may be put on top of it (ExitIntent.tsx). */
let paying = false;
export const setPaying = (on: boolean) => {
  paying = on;
};
export const isPaying = () => paying;

/** Marks the extra history entry that lets the results page answer the first Back press (ExitIntent.tsx). */
export const BACK_GUARD = 'mirrorBackGuard';
export const onBackGuard = () => !!window.history.state?.[BACK_GUARD];

/**
 * Takes that extra entry out again. Called before leaving for the paid report, which replaces the results in the history:
 * otherwise Back from the report would land on the paywall underneath it.
 */
export function dropBackGuard(): Promise<void> {
  if (!onBackGuard()) return Promise.resolve();
  return new Promise((done) => {
    const finish = () => {
      clearTimeout(t);
      window.removeEventListener('popstate', finish);
      done();
    };
    const t = setTimeout(finish, 500); // a browser that never answers must not hold back a paid report
    window.addEventListener('popstate', finish);
    window.history.back();
  });
}
