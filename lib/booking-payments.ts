import 'server-only';

import type Stripe from 'stripe';
import { createAdminClient } from './supabase/admin';
import { isServiceRoleConfigured } from './supabase/config';
import { sendBookingConfirmation } from './booking-confirmation';

/** Booking rows paid by one Checkout session, with the amount each one paid. */
function sessionBookings(session: Stripe.Checkout.Session): { id: string; amount: number }[] {
  const m = session.metadata ?? {};
  if (!m.bookingId) return [];
  const total = (session.amount_total ?? 0) / 100;
  if (!m.addonBookingId) return [{ id: m.bookingId, amount: total }];
  // An add-on course paid in the same checkout has its own booking row.
  const addonAmount = Math.min(total, Number(m.addonFee ?? 0) || 0);
  return [
    { id: m.bookingId, amount: Math.round((total - addonAmount) * 100) / 100 },
    { id: m.addonBookingId, amount: addonAmount },
  ];
}

/**
 * Mark a booking (and any add-on booking) paid from a completed Checkout
 * session. Idempotent: only the first call (unpaid → paid) sends the
 * customer's confirmation email, so the webhook and the success page can both
 * call it safely.
 */
export async function confirmBookingPayment(session: Stripe.Checkout.Session): Promise<void> {
  const rows = sessionBookings(session);
  if (session.payment_status !== 'paid' || rows.length === 0 || !isServiceRoleConfigured()) return;

  const db = createAdminClient();
  const full = session.metadata?.payment === 'full';

  for (const row of rows) {
    const update: Record<string, unknown> = {
      payment_status: full ? 'paid' : 'deposit_paid',
      stripe_session_id: session.id,
      amount_paid: row.amount,
      paid_at: new Date().toISOString(),
    };
    if (full) update.booking_status = 'confirmed';

    let { data: changed, error } = await db
      .from('bookings')
      .update(update)
      .eq('id', row.id)
      .in('payment_status', ['unpaid', 'expired'])
      .select('id, course_id');
    if (error && error.code === 'PGRST204') {
      // Pay-online columns not migrated yet: record the essentials only.
      ({ data: changed, error } = await db
        .from('bookings')
        .update({ payment_status: update.payment_status, stripe_session_id: session.id, ...(full ? { booking_status: 'confirmed' } : {}) })
        .eq('id', row.id)
        .in('payment_status', ['unpaid', 'expired'])
        .select('id, course_id'));
    }
    if (error) throw error;

    const bookingRowId = changed?.[0]?.id as string | undefined;
    if (!bookingRowId) continue; // already confirmed earlier

    // The course space was held by the database when the booking was created
    // (supabase/booking-capacity.sql), so nothing to count here.
    if (full) await sendBookingConfirmation(bookingRowId);
  }
}

/** An abandoned / expired Checkout session releases the unpaid booking(s). */
export async function expireBookingPayment(session: Stripe.Checkout.Session): Promise<void> {
  const ids = sessionBookings(session).map((r) => r.id);
  if (ids.length === 0 || !isServiceRoleConfigured()) return;
  await createAdminClient()
    .from('bookings')
    .update({ payment_status: 'expired', booking_status: 'cancelled' })
    .in('id', ids)
    .eq('payment_status', 'unpaid');
}
