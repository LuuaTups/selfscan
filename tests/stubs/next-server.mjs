// The real next/server, except `after()`: outside a Next.js request it throws, so here the callbacks are queued and the test
// runs them with flushAfter() (tests/helpers.ts).
export { NextRequest, NextResponse, ImageResponse, userAgent, userAgentFromString, URLPattern, connection } from 'next/server.js';

const g = globalThis;
g.__afterQueue ??= [];
export function after(task) {
  g.__afterQueue.push(task);
}
