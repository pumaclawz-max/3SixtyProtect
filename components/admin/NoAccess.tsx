import { Lock } from 'lucide-react';

/** Shown in place of an admin page the signed-in user's role doesn't cover. */
export function NoAccess({ what }: { what: string }) {
  return (
    <div className="mx-auto mt-10 flex max-w-lg flex-col items-center border border-ink-950 bg-white px-6 py-12 text-center">
      <Lock className="h-7 w-7 text-ink-500" />
      <h1 className="mt-4 font-heading text-xl font-bold uppercase tracking-tight text-ink-900">No access</h1>
      <p className="mt-2 text-sm text-ink-500">
        Your role doesn’t include access to {what}. Ask an admin to change your role or add the permission under Users.
      </p>
    </div>
  );
}
