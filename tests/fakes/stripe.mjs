// A stand-in for the Stripe SDK in unit tests: PaymentIntents live in globalThis.__stripe.paymentIntents (a Map).
const state = (globalThis.__stripe ??= { paymentIntents: new Map(), calls: [] });

export default class Stripe {
  constructor() {
    const log = (name, arg) => state.calls.push([name, arg]);
    this.paymentIntents = {
      retrieve: async (id) => {
        log('paymentIntents.retrieve', id);
        const pi = state.paymentIntents.get(id);
        if (!pi) throw Object.assign(new Error(`No such payment_intent: ${id}`), { code: 'resource_missing' });
        return { ...pi };
      },
    };
    this.customers = { update: async (id, body) => (log('customers.update', { id, body }), { id }) };
    this.paymentMethods = { retrieve: async (id) => (log('paymentMethods.retrieve', id), { id, billing_details: {} }) };
    this.subscriptions = { retrieve: async () => { throw new Error('no subscriptions in this test'); } };
  }
}
