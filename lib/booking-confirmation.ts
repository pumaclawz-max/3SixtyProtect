import 'server-only';

import { SITE } from './constants';
import { sendCustomerEmail } from './email';
import { createAdminClient } from './supabase/admin';
import { formatDateRange, formatPrice, formatTimeRange } from './utils';

/**
 * Joining instructions included in every booking confirmation email.
 * Plain sentences, no em dashes (client copy preference). Edit freely.
 */
export const JOINING_INSTRUCTIONS: string[] = [
  'Please arrive 15 minutes before the start time on the first day so we can sign you in.',
  'Bring your identity documents. We must check these against the SIA’s list of acceptable documents before you can sit your exams, and we will confirm exactly what to bring before the course starts.',
  'Bring a pen and notepad, and something to eat and drink. Wear comfortable clothing: some courses include practical and physical intervention sessions.',
  `If anything changes or you have a question, reply to this email or call us on ${SITE.phone}.`,
];

interface ConfirmationRow {
  id: string;
  reference: string | null;
  customer_name: string;
  customer_email: string;
  amount_paid: number | null;
  confirmation_sent_at?: string | null;
  courses: {
    title: string;
    start_date: string;
    end_date: string;
    start_time: string | null;
    end_time: string | null;
    location: string;
  } | null;
}

/**
 * Email the customer their booking confirmation and joining instructions.
 * Never throws: a failed email must not fail the payment webhook. Records
 * confirmation_sent_at when the column exists (supabase/booking-capacity.sql).
 */
export async function sendBookingConfirmation(bookingId: string): Promise<boolean> {
  try {
    const db = createAdminClient();
    const { data, error } = await db
      .from('bookings')
      .select('*, courses(title, start_date, end_date, start_time, end_time, location)')
      .eq('id', bookingId)
      .maybeSingle();
    if (error || !data) {
      if (error) console.error('[confirmation] load failed:', error.message);
      return false;
    }
    const b = data as unknown as ConfirmationRow;
    if (b.confirmation_sent_at) return true;

    const course = b.courses;
    const firstName = b.customer_name.trim().split(/\s+/)[0] || b.customer_name;
    const times = course ? formatTimeRange(course.start_time, course.end_time) : '';

    const sent = await sendCustomerEmail(b.customer_email, {
      subject: `Booking confirmed${b.reference ? ` (${b.reference})` : ''}: ${course?.title ?? 'your course'}`,
      heading: 'Your booking is confirmed',
      intro: [
        `Hi ${firstName},`,
        'Thank you for booking with 3Sixty Protect. Your payment has been received and your place is confirmed. Here are your booking details.',
      ],
      rows: [
        ['Reference', b.reference ?? ''],
        ['Course', course?.title ?? ''],
        ['Dates', course ? formatDateRange(course.start_date, course.end_date) : ''],
        ['Times', times ? `${times} daily` : ''],
        ['Location', course?.location ?? ''],
        ['Paid', b.amount_paid != null ? formatPrice(Number(b.amount_paid)) : ''],
      ],
      outro: ['Joining instructions', ...JOINING_INSTRUCTIONS, 'We look forward to seeing you.', 'The 3Sixty Protect team'],
      link: { label: 'Training calendar', href: `${SITE.url.replace(/\/$/, '')}/calendar` },
    });

    if (sent) {
      const { error: stampError } = await db
        .from('bookings')
        .update({ confirmation_sent_at: new Date().toISOString() })
        .eq('id', bookingId);
      // PGRST204: column not migrated yet. Harmless.
      if (stampError && stampError.code !== 'PGRST204') console.error('[confirmation] stamp failed:', stampError.message);
    }
    return sent;
  } catch (err) {
    console.error('[confirmation] failed:', err);
    return false;
  }
}
