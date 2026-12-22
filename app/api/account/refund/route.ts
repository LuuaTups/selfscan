import { NextResponse } from 'next/server';

// Self-serve refunds are switched off: nothing a customer can trigger refunds or cancels a paid subscription.
// Refunds and cancellations are handled by request (/cancel, or support), by hand in Stripe.
const gone = () => NextResponse.json({ error: 'Refunds are handled by request — contact support.' }, { status: 410 });

export const POST = gone;
export const GET = gone;
