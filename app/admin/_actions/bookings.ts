'use server';

import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  isServiceRoleConfigured,
  isSupabaseConfigured,
} from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';
import { hasCapability } from '@/lib/auth';
import { getStripe } from '@/lib/stripe';
import { z } from 'zod';

async function db() {
  return isServiceRoleConfigured() ? createAdminClient() : await createClient();
}

/** Update a booking's status (used by a form select + submit). */
export async function setBookingStatusAction(formData: FormData) {
  if (!isSupabaseConfigured() || !(await hasCapability('bookings.manage'))) return;
  const id = String(formData.get('id') ?? '');
  const status = String(formData.get('booking_status') ?? '');
  const allowed = ['new', 'confirmed', 'cancelled', 'completed'];
  if (!id || !allowed.includes(status)) return;

  const { error } = await (await db())
    .from('bookings')
    .update({ booking_status: status })
    .eq('id', id);
  if (error) console.error('[admin] setBookingStatus failed:', error);

  revalidatePath('/admin/bookings');
  revalidatePath(`/admin/bookings/${id}`);
  revalidatePath('/admin/dashboard');
}

export interface RefundFormState {
  status: 'idle' | 'success' | 'error';
  message?: string;
}

/**
 * Cancel a paid booking and refund it through Stripe. The refund amount can
 * be less than was paid (for example to keep an admin fee). Cancelling gives
 * the course space back (supabase/booking-capacity.sql).
 */
export async function refundBookingAction(_prev: RefundFormState, formData: FormData): Promise<RefundFormState> {
  if (!isServiceRoleConfigured()) return { status: 'error', message: 'Refunds need the Supabase service-role key.' };
  if (!(await hasCapability('bookings.refund'))) return { status: 'error', message: 'You are not authorised to issue refunds.' };

  const stripe = getStripe();
  if (!stripe) return { status: 'error', message: 'Stripe is not configured.' };

  const id = String(formData.get('id') ?? '');
  if (!z.string().uuid().safeParse(id).success) return { status: 'error', message: 'Missing booking.' };
  if (formData.get('confirm') !== 'yes') {
    return { status: 'error', message: 'Tick the box to confirm the cancellation and refund.' };
  }

  const admin = createAdminClient();
  const { data: booking, error } = await admin
    .from('bookings')
    .select('id, reference, payment_status, amount_paid, refunded_amount, stripe_session_id')
    .eq('id', id)
    .maybeSingle();
  if (error || !booking) return { status: 'error', message: 'Booking not found.' };

  const paid = Number(booking.amount_paid ?? 0);
  const alreadyRefunded = Number(booking.refunded_amount ?? 0);
  const refundable = Math.round((paid - alreadyRefunded) * 100) / 100;
  if (!booking.stripe_session_id || !['paid', 'deposit_paid', 'partially_refunded'].includes(booking.payment_status) || refundable <= 0) {
    return { status: 'error', message: 'There is no online payment left to refund on this booking.' };
  }

  const amountField = String(formData.get('amount') ?? '').trim();
  const amount = amountField === '' ? refundable : Number(amountField);
  if (!Number.isFinite(amount) || amount <= 0 || amount > refundable) {
    return { status: 'error', message: `Enter an amount between £0.01 and £${refundable.toFixed(2)}.` };
  }
  const pence = Math.round(amount * 100);

  try {
    const session = await stripe.checkout.sessions.retrieve(booking.stripe_session_id);
    const paymentIntent = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id;
    if (!paymentIntent) return { status: 'error', message: 'Stripe has no payment for this booking.' };

    await stripe.refunds.create(
      {
        payment_intent: paymentIntent,
        amount: pence,
        reason: 'requested_by_customer',
        metadata: { bookingId: booking.id, reference: booking.reference ?? '' },
      },
      // Same booking, same amount, same prior refunds → same refund. Stops a
      // double click refunding twice.
      { idempotencyKey: `refund-${booking.id}-${Math.round(alreadyRefunded * 100)}-${pence}` },
    );
  } catch (err) {
    console.error('[admin] refund failed:', err);
    const message = err instanceof Error ? err.message : 'Stripe refused the refund.';
    return { status: 'error', message: `Refund failed: ${message}` };
  }

  const totalRefunded = Math.round((alreadyRefunded + amount) * 100) / 100;
  const { error: updateError } = await admin
    .from('bookings')
    .update({
      booking_status: 'cancelled',
      payment_status: totalRefunded >= paid ? 'refunded' : 'partially_refunded',
      refunded_amount: totalRefunded,
      refunded_at: new Date().toISOString(),
    })
    .eq('id', id);
  if (updateError) {
    console.error('[admin] refund recorded in Stripe but booking update failed:', updateError);
    return {
      status: 'error',
      message: 'The refund went through in Stripe, but the booking could not be updated. Set its status to Cancelled by hand.',
    };
  }

  revalidatePath('/admin/bookings');
  revalidatePath(`/admin/bookings/${id}`);
  revalidatePath('/admin/dashboard');
  return { status: 'success', message: `Refunded £${amount.toFixed(2)} and cancelled the booking. The space is free again.` };
}
