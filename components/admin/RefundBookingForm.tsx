'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { refundBookingAction, type RefundFormState } from '@/app/admin/_actions/bookings';
import { Button } from '@/components/ui/Button';

const initialState: RefundFormState = { status: 'idle' };

function Submit() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="sm" variant="outline" disabled={pending}>
      {pending ? 'Refunding…' : 'Cancel and refund'}
    </Button>
  );
}

/** Cancel a paid booking and refund all or part of it through Stripe. */
export function RefundBookingForm({ id, refundable }: { id: string; refundable: number }) {
  const [state, action] = useActionState(refundBookingAction, initialState);

  if (state.status === 'success') {
    return <p className="border border-ink-950 px-4 py-3 text-sm text-ink-800">{state.message}</p>;
  }

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <label className="block text-sm text-ink-800">
        <span className="font-mono text-[11px] uppercase tracking-[0.05em] text-ink-500">Refund amount (£)</span>
        <input
          type="number"
          name="amount"
          step="0.01"
          min="0.01"
          max={refundable.toFixed(2)}
          defaultValue={refundable.toFixed(2)}
          className="mt-1 block h-9 w-40 border border-ink-400 bg-background px-3 text-sm focus:border-2 focus:border-ink-950 focus:outline-none"
        />
        <span className="mt-1 block text-xs text-ink-500">
          Up to £{refundable.toFixed(2)}. Lower it to keep a cancellation fee.
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm text-ink-800">
        <input type="checkbox" name="confirm" value="yes" className="mt-0.5 h-4 w-4 accent-ink-950" />
        <span>Cancel this booking, free up the space and send the refund. This can’t be undone.</span>
      </label>
      {state.status === 'error' ? <p className="text-sm text-red-700">{state.message}</p> : null}
      <Submit />
    </form>
  );
}
