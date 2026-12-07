import 'server-only';

import type Stripe from 'stripe';
import { createAdminClient } from './supabase/admin';
import { isServiceRoleConfigured } from './supabase/config';
import { sendBookingConfirmation } from './booking-confirmation';

/**
 * Mark a booking paid from a completed Checkout session. Idempotent: only the
 * first call (unpaid → paid) sends the customer's confirmation email, so the
 * webhook and the success page can both call it safely.
 */
export async function confirmBookingPayment(session: Stripe.Checkout.Session): Promise<void> {
  const bookingId = session.metadata?.bookingId;
  if (session.payment_status !== 'paid' || !bookingId || !isServiceRoleConfigured()) return;

  const db = createAdminClient();
  const full = session.metadata?.payment === 'full';
  const update: Record<string, unknown> = {
    payment_status: full ? 'paid' : 'deposit_paid',
    stripe_session_id: session.id,
    amount_paid: (session.amount_total ?? 0) / 100,
    paid_at: new Date().toISOString(),
  };
  if (full) update.booking_status = 'confirmed';

  let { data: changed, error } = await db
    .from('bookings')
    .update(update)
    .eq('id', bookingId)
    .in('payment_status', ['unpaid', 'expired'])
    .select('id, course_id');
  if (error && error.code === 'PGRST204') {
    // Pay-online columns not migrated yet: record the essentials only.
    ({ data: changed, error } = await db
      .from('bookings')
      .update({ payment_status: update.payment_status, stripe_session_id: session.id, ...(full ? { booking_status: 'confirmed' } : {}) })
      .eq('id', bookingId)
      .in('payment_status', ['unpaid', 'expired'])
      .select('id, course_id'));
  }
  if (error) throw error;

  const bookingRowId = changed?.[0]?.id as string | undefined;
  if (!bookingRowId) return; // already confirmed earlier

  // The course space was held by the database when the booking was created
  // (supabase/booking-capacity.sql), so nothing to count here.
  if (full) await sendBookingConfirmation(bookingRowId);
}

/** An abandoned / expired Checkout session releases the unpaid booking. */
export async function expireBookingPayment(session: Stripe.Checkout.Session): Promise<void> {
  const bookingId = session.metadata?.bookingId;
  if (!bookingId || !isServiceRoleConfigured()) return;
  await createAdminClient()
    .from('bookings')
    .update({ payment_status: 'expired', booking_status: 'cancelled' })
    .eq('id', bookingId)
    .eq('payment_status', 'unpaid');
}
