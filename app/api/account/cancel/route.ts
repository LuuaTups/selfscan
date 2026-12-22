import { NextResponse } from 'next/server';

// Switched off: nothing a customer can trigger cancels a subscription in Stripe. Cancelling is by request
// (POST /api/cancel-request from /account or /cancel), done by hand in Stripe.
const gone = () => NextResponse.json({ error: 'Cancelling is handled by request — use the form at /cancel.' }, { status: 410 });

export const POST = gone;
export const GET = gone;
