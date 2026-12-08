import 'server-only';

import Stripe from 'stripe';

/**
 * Stripe client for booking payments. Returns null until STRIPE_SECRET_KEY is
 * set, so the build never requires Stripe and bookings fall back to
 * request-only. Use test keys (sk_test_...) anywhere other than production.
 */
let stripe: Stripe | null = null;

export function getStripe(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  if (!stripe) {
    // Use the account's default API version (avoids pinning a literal that
    // must match the installed SDK's type). Pin explicitly when you go live.
    stripe = new Stripe(key);
  }
  return stripe;
}

export function isStripeEnabled(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

/**
 * How we describe the ways to pay on the booking page.
 *
 * Checkout uses the payment methods switched on in the Stripe Dashboard
 * (Settings, then Payment methods), so cards, Apple Pay, Google Pay and Klarna
 * need no code. Set STRIPE_WALLETS_ENABLED / STRIPE_KLARNA_ENABLED to "true"
 * once they are switched on there, so the site mentions them.
 *
 * Klarna is a regulated credit product in the UK, so we only name it and do
 * not advertise instalment terms; Klarna shows its own terms at checkout.
 */
export function paymentMethodNames(): string[] {
  const names = ['card'];
  if (process.env.STRIPE_WALLETS_ENABLED === 'true') names.push('Apple Pay', 'Google Pay');
  if (process.env.STRIPE_KLARNA_ENABLED === 'true') names.push('Klarna');
  return names;
}

/** "card", "card or Klarna", "card, Apple Pay, Google Pay or Klarna". */
export function paymentMethodsLabel(): string {
  const names = paymentMethodNames();
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`;
}

/**
 * Create a Stripe Checkout session for the FULL course fee.
 * Booking context travels in metadata so the webhook and success page can
 * reconcile the booking. Sessions expire after 30 minutes if not completed.
 */
export async function createCheckoutSession(params: {
  courseTitle: string;
  courseId?: string;
  courseDates: string;
  location: string;
  amount: number; // full course fee (GBP)
  /** Optional add-on course paid in the same checkout (its own booking row). */
  addon?: { title: string; dates: string; amount: number; bookingId: string; reference: string };
  bookingId: string;
  reference: string;
  successUrl: string;
  cancelUrl: string;
  customerEmail?: string;
}): Promise<{ url: string; id: string } | null> {
  const client = getStripe();
  if (!client) return null;

  const addon = params.addon;
  const total = params.amount + (addon?.amount ?? 0);

  // No payment_method_types: Checkout offers whatever is switched on in the
  // Stripe Dashboard (cards, wallets, Klarna) that suits the customer.
  const session = await client.checkout.sessions.create({
    mode: 'payment',
    locale: 'en-GB',
    customer_email: params.customerEmail,
    client_reference_id: params.reference,
    expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: 'gbp',
          unit_amount: Math.round(params.amount * 100),
          product_data: {
            name: params.courseTitle,
            description: `${params.courseDates}, ${params.location}. Booking ref ${params.reference}.`,
          },
        },
      },
      ...(addon
        ? [
            {
              quantity: 1,
              price_data: {
                currency: 'gbp',
                unit_amount: Math.round(addon.amount * 100),
                product_data: {
                  name: addon.title,
                  description: `${addon.dates}, ${params.location}. Booking ref ${addon.reference}.`,
                },
              },
            },
          ]
        : []),
    ],
    payment_intent_data: {
      description: addon
        ? `${params.courseTitle} + ${addon.title} (${params.reference})`
        : `${params.courseTitle} (${params.reference})`,
      metadata: { bookingId: params.bookingId, reference: params.reference },
    },
    metadata: {
      bookingId: params.bookingId,
      reference: params.reference,
      courseTitle: params.courseTitle,
      courseId: params.courseId ?? '',
      fee: String(total),
      payment: 'full',
      ...(addon
        ? {
            courseTitle: `${params.courseTitle} + ${addon.title}`.slice(0, 480),
            addonBookingId: addon.bookingId,
            addonFee: String(addon.amount),
          }
        : {}),
    },
    success_url: params.successUrl,
    cancel_url: params.cancelUrl,
  });

  return session.url ? { url: session.url, id: session.id } : null;
}
