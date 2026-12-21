import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Self-contained server bundle (.next/standalone) — what gets uploaded to the Zone server.
  output: 'standalone',
  // PGlite (embedded Postgres used when DATABASE_URL is empty) ships WASM — keep it out of the bundle.
  serverExternalPackages: ['@electric-sql/pglite', 'pg', 'nodemailer'],
  // Lets you open the dev server from your phone on the same Wi-Fi (http://<your-computer-ip>:3000).
  allowedDevOrigins: ['192.168.*.*', '10.*.*.*', '*.trycloudflare.com', '*.ngrok-free.app'],
  poweredByHeader: false,
  // Stripe's card fields live in a frame on js.stripe.com and load our body font from here (Paywall.tsx → STRIPE_FONTS).
  headers: async () => [{ source: '/fonts/:file*', headers: [{ key: 'Access-Control-Allow-Origin', value: '*' }, { key: 'Cache-Control', value: 'public, max-age=2592000' }] }],
};

export default nextConfig;
