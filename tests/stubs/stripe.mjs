// A recording stand-in for the Stripe SDK. Nothing here talks to Stripe.
//
// Every API call (stripe().subscriptions.retrieve(...), stripe().invoicePayments.list(...), ...) is appended to
// globalThis.__stripe.calls and answered by the handler a test registered in globalThis.__stripe.handlers under the same
// name ("subscriptions.retrieve"). A call without a handler throws, so a test can't silently pass on an unexpected call.
// Webhook signatures are checked by the real SDK's code, so the route is tested against genuinely signed payloads.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Real = require('stripe');

const g = globalThis;
g.__stripe ??= { calls: [], handlers: {}, constructed: 0 };

function resource(prefix) {
  return new Proxy(
    {},
    {
      get(_t, prop) {
        if (typeof prop !== 'string' || prop === 'then') return undefined;
        const name = `${prefix}.${prop}`;
        return async (...args) => {
          g.__stripe.calls.push({ name, args });
          const h = g.__stripe.handlers[name];
          if (!h) throw new Error(`unstubbed Stripe call: ${name}`);
          return h(...args);
        };
      },
    },
  );
}

export default class FakeStripe {
  constructor(key, opts) {
    g.__stripe.constructed++;
    this.key = key;
    this.opts = opts;
    this.webhooks = Real.webhooks;
    return new Proxy(this, {
      get(target, prop) {
        if (prop in target || typeof prop !== 'string') return target[prop];
        return resource(prop);
      },
    });
  }
}
FakeStripe.webhooks = Real.webhooks;
FakeStripe.errors = Real.errors;
