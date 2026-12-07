// ─────────────────────────────────────────────────────────────
// Role → capability mapping for the admin portal.
//
// Roles are values of admin_users.role (free text today). The existing
// 'admin' role keeps full access so nobody is locked out by this module.
// admin_users.permissions (text[]) can grant individual capabilities to a
// user on top of their role ("Standard admin user" in the spec).
// ─────────────────────────────────────────────────────────────

export type AdminRole =
  | 'super_admin'
  | 'admin'
  | 'vetting_admin'
  | 'vetting_reviewer'
  | 'manager'
  | 'trainer'
  | 'standard';

export type Capability =
  | 'screening.view' // see the queue, case summaries and progress
  | 'screening.manage' // create cases, add and edit screening records
  | 'screening.review' // record a final review decision
  | 'screening.evidence' // open / upload sensitive evidence files
  | 'screening.reopen' // reopen a completed case
  | 'courses.manage' // create and edit courses, dates, prices, spaces, types and locations
  | 'bookings.view' // see bookings and delegates' personal details
  | 'bookings.manage' // change a booking's status, cancel without refund
  | 'bookings.refund'; // cancel a paid booking and refund it through Stripe

export const SCREENING_CAPABILITIES: Capability[] = [
  'screening.view',
  'screening.manage',
  'screening.review',
  'screening.evidence',
  'screening.reopen',
];

export const BOOKING_CAPABILITIES: Capability[] = [
  'courses.manage',
  'bookings.view',
  'bookings.manage',
  'bookings.refund',
];

export const ALL_CAPABILITIES: Capability[] = [...BOOKING_CAPABILITIES, ...SCREENING_CAPABILITIES];

// Mirrored in the database by admin_has_capability() in
// supabase/booking-capacity.sql. Change both together.
const ROLE_CAPABILITIES: Record<AdminRole, Capability[]> = {
  super_admin: ALL_CAPABILITIES,
  admin: ALL_CAPABILITIES,
  vetting_admin: ['screening.view', 'screening.manage', 'screening.evidence'],
  vetting_reviewer: ['screening.view', 'screening.review', 'screening.evidence', 'screening.reopen'],
  // Managers run the training side and see screening progress, but not the
  // sensitive screening documents.
  manager: ['courses.manage', 'bookings.view', 'bookings.manage', 'bookings.refund', 'screening.view'],
  // Trainers see who is booked on their courses but can't change anything.
  trainer: ['bookings.view'],
  // Office staff run courses and bookings but can't issue refunds.
  standard: ['courses.manage', 'bookings.view', 'bookings.manage'],
};

export const ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: 'Super admin',
  admin: 'Admin',
  vetting_admin: 'Vetting administrator',
  vetting_reviewer: 'Vetting reviewer',
  manager: 'Manager',
  trainer: 'Trainer',
  standard: 'Standard admin user',
};

function isAdminRole(role: string): role is AdminRole {
  return Object.prototype.hasOwnProperty.call(ROLE_CAPABILITIES, role);
}

function isCapability(value: string): value is Capability {
  return (ALL_CAPABILITIES as string[]).includes(value);
}

/** Capabilities for a role plus any individually granted permissions. */
export function capabilitiesFor(
  role: string | null | undefined,
  permissions: readonly string[] = [],
): Set<Capability> {
  const caps = new Set<Capability>();
  if (role && isAdminRole(role)) {
    for (const cap of ROLE_CAPABILITIES[role]) caps.add(cap);
  }
  for (const p of permissions) {
    if (isCapability(p)) caps.add(p);
  }
  return caps;
}
