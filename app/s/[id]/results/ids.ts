/** The checkout section at the end of the results. Plain module: shared by the checkout and the floating button. */
export const CHECKOUT_ID = 'unlock-dossier';
/** Fired by the checkout when its exit offer opens or closes, for the floating button. */
export const DEAL_EVENT = 'unlock-deal';
/** covered: the exit offer sits where the floating button would be. price: what the report costs today, once the exit price is on. */
export type DealDetail = { covered: boolean; price: string | null };
