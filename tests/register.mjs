// Lets `node --test` run the app's TypeScript as is (Node strips the types itself): resolves "@/…" and extensionless
// imports to .ts files, turns 'server-only' into an empty module, and swaps the Stripe SDK for tests/fakes/stripe.mjs.
import { register } from 'node:module';
register(new URL('./hooks.mjs', import.meta.url));
