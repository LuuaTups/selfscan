import { NextResponse } from 'next/server';
import { getUser } from '@/lib/session';
import { stripe } from '@/lib/stripe';
import { APP_URL } from '@/lib/config';

// Stripe's hosted page for updating the card and downloading invoices.
export async function POST() {
  const user = await getUser();
  if (!user?.stripe_customer_id) return NextResponse.json({ error: 'No billing account' }, { status: 404 });
  const session = await stripe().billingPortal.sessions.create({
    customer: user.stripe_customer_id,
    return_url: `${APP_URL}/account`,
    ...(process.env.STRIPE_PORTAL_CONFIG ? { configuration: process.env.STRIPE_PORTAL_CONFIG } : {}),
  });
  return NextResponse.json({ url: session.url });
}
