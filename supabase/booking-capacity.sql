-- ════════════════════════════════════════════════════════════════════
-- 3Sixty Protect: course spaces held by the database
-- Run in the Supabase SQL editor BEFORE deploying the code that relies on it.
-- Safe to re-run.
--
-- Before this file, spaces were counted in two places:
--   * schema.sql's insert trigger took a space as soon as a booking row was
--     created (including unpaid ones that were then abandoned), and
--   * the Stripe webhook took another space when payment completed.
-- So a paid booking could use two spaces and an abandoned checkout never gave
-- its space back.
--
-- From now on the database is the only place that changes available_spaces:
--   * a new booking holds one space, and is refused if none are left
--     (raises 'course_full', so two people can't pay for the last space);
--   * a booking that becomes cancelled (checkout expired, staff cancel,
--     refund) gives its space back;
--   * a cancelled booking that is reinstated takes a space again.
-- The app no longer touches available_spaces when payment is confirmed.
-- ════════════════════════════════════════════════════════════════════

-- Refund tracking for the admin "cancel and refund" action.
alter table bookings add column if not exists refunded_amount numeric(10,2);
alter table bookings add column if not exists refunded_at     timestamptz;
alter table bookings add column if not exists cancelled_at    timestamptz;
alter table bookings add column if not exists confirmation_sent_at timestamptz;

-- Take one space from a course. Returns false when none are left.
create or replace function take_course_space(p_course_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  left_after integer;
begin
  if p_course_id is null then
    return true;
  end if;

  update courses
     set available_spaces = available_spaces - 1,
         status = case
                    when available_spaces - 1 = 0 and status = 'published' then 'fully_booked'::course_status
                    else status
                  end
   where id = p_course_id
     and available_spaces > 0
  returning available_spaces into left_after;

  return found;
end $$;

-- Give one space back, never above max_spaces, and reopen a fully booked course.
create or replace function release_course_space(p_course_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_course_id is null then
    return;
  end if;

  update courses
     set available_spaces = least(available_spaces + 1, max_spaces),
         status = case
                    when status = 'fully_booked' then 'published'::course_status
                    else status
                  end
   where id = p_course_id;
end $$;

-- These helpers are SECURITY DEFINER, so nobody outside the database may call
-- them directly (Supabase would otherwise expose them as public RPCs and let
-- anyone add or remove spaces). Only the booking trigger below uses them; it
-- runs as the function owner, so it keeps access.
revoke execute on function take_course_space(uuid)    from public;
revoke execute on function release_course_space(uuid) from public;
do $$ begin
  revoke execute on function take_course_space(uuid)    from anon, authenticated;
  revoke execute on function release_course_space(uuid) from anon, authenticated;
exception when undefined_object then null; end $$;

create or replace function apply_booking_to_course()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.booking_status <> 'cancelled' then
      if not take_course_space(new.course_id) then
        raise exception 'course_full' using errcode = 'P0001', hint = 'No spaces left on this course';
      end if;
    end if;
    return new;
  end if;

  -- UPDATE
  if old.booking_status <> 'cancelled' and new.booking_status = 'cancelled' then
    perform release_course_space(old.course_id);
    new.cancelled_at := coalesce(new.cancelled_at, now());
  elsif old.booking_status = 'cancelled' and new.booking_status <> 'cancelled' then
    -- Reinstated (for example a late Klarna payment after the checkout expired,
    -- or staff reopening a booking). Take a space if there is one; if the course
    -- has since filled, keep the booking rather than lose a paid customer, and
    -- let staff sort out the overbooking.
    perform take_course_space(new.course_id);
    new.cancelled_at := null;
  elsif old.course_id is distinct from new.course_id and new.booking_status <> 'cancelled' then
    -- Moved to another date by staff.
    perform release_course_space(old.course_id);
    if not take_course_space(new.course_id) then
      raise exception 'course_full' using errcode = 'P0001', hint = 'No spaces left on the new course';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists bookings_apply_to_course on bookings;
-- BEFORE so the UPDATE branch can set cancelled_at on the same row.
create trigger bookings_apply_to_course
  before insert or update of booking_status, course_id on bookings
  for each row execute function apply_booking_to_course();

-- ── Optional: recount spaces after the old double counting ──────────
-- Preview first. "should_be" counts every booking that is not cancelled.
-- Unpaid bookings older than an hour are abandoned checkouts from before this
-- change; cancel those first if you want them to free their space:
--
--   update bookings set booking_status = 'cancelled', payment_status = 'expired'
--    where payment_status = 'unpaid' and stripe_session_id is not null
--      and booking_status = 'new' and created_at < now() - interval '1 hour';
--
-- select c.id, c.title, c.start_date, c.max_spaces, c.available_spaces,
--        greatest(c.max_spaces - count(b.id) filter (where b.booking_status <> 'cancelled'), 0) as should_be
--   from courses c left join bookings b on b.course_id = c.id
--  where c.start_date >= current_date
--  group by c.id order by c.start_date;
--
-- Then, if the preview looks right:
--
-- update courses c
--    set available_spaces = greatest(c.max_spaces - coalesce(n.taken, 0), 0)
--   from (select course_id, count(*) as taken from bookings
--          where booking_status <> 'cancelled' group by course_id) n
--  where n.course_id = c.id and c.start_date >= current_date;

-- ════════════════════════════════════════════════════════════════════
-- Role permissions enforced by the database, not just the app
--
-- Before this, every admin_users row (any role) could write courses and
-- bookings directly through the Supabase API, so a read-only role such as
-- Trainer could bypass the app's checks. These policies mirror
-- lib/permissions.ts: keep the two in step when roles change.
-- The app's server actions use the service-role key, which bypasses RLS, so
-- they are unaffected.
-- ════════════════════════════════════════════════════════════════════

-- Needs admin_users.permissions (added by screening.sql); add it if missing.
alter table admin_users add column if not exists permissions text[] not null default '{}';

create or replace function admin_has_capability(cap text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from admin_users a
     where a.id = auth.uid()
       and (
         cap = any (a.permissions)
         or a.role in ('admin', 'super_admin')
         or (a.role = 'manager'  and cap in ('courses.manage', 'bookings.view', 'bookings.manage', 'bookings.refund', 'screening.view'))
         or (a.role = 'standard' and cap in ('courses.manage', 'bookings.view', 'bookings.manage'))
         or (a.role = 'trainer'  and cap in ('bookings.view'))
         or (a.role = 'vetting_admin'    and cap in ('screening.view', 'screening.manage', 'screening.evidence'))
         or (a.role = 'vetting_reviewer' and cap in ('screening.view', 'screening.review', 'screening.evidence', 'screening.reopen'))
       )
  );
$$;
-- Everyone who reads courses or bookings evaluates these policies, including
-- anonymous website visitors, so anon and authenticated must be able to call
-- this function. It only ever answers about the caller (auth.uid()), and
-- returns false for anonymous visitors. Revoking it from anon makes every
-- public course query fail, and the website then shows no courses.
grant execute on function admin_has_capability(text) to public;

-- courses: any admin may read (drafts included); only courses.manage may write.
drop policy if exists "courses admin all" on courses;
drop policy if exists "courses admin read" on courses;
create policy "courses admin read" on courses
  for select using (is_admin());
drop policy if exists "courses admin write" on courses;
create policy "courses admin write" on courses
  for all using (admin_has_capability('courses.manage')) with check (admin_has_capability('courses.manage'));

-- course types and locations follow courses.
do $$ begin
  drop policy if exists "course_types admin all" on course_types;
  create policy "course_types admin all" on course_types
    for all using (admin_has_capability('courses.manage')) with check (admin_has_capability('courses.manage'));
exception when undefined_table then null; end $$;
do $$ begin
  drop policy if exists "course_locations admin all" on course_locations;
  create policy "course_locations admin all" on course_locations
    for all using (admin_has_capability('courses.manage')) with check (admin_has_capability('courses.manage'));
exception when undefined_table then null; end $$;

-- bookings: read needs bookings.view; change needs bookings.manage.
drop policy if exists "bookings admin read" on bookings;
create policy "bookings admin read" on bookings
  for select using (admin_has_capability('bookings.view'));
drop policy if exists "bookings admin update" on bookings;
create policy "bookings admin update" on bookings
  for update using (admin_has_capability('bookings.manage')) with check (admin_has_capability('bookings.manage'));
drop policy if exists "bookings admin delete" on bookings;
create policy "bookings admin delete" on bookings
  for delete using (admin_has_capability('bookings.manage'));

-- Payment and refund fields are only ever set by the server (service role).
-- Signed-in staff may change a booking's status and notes directly, nothing else.
do $$ begin
  revoke update on bookings from anon, authenticated;
  grant update (booking_status, message) on bookings to authenticated;
exception when undefined_object then null; end $$;

-- Anyone may create a booking, but only as a new, unpaid request: nobody can
-- insert a booking that claims to be paid, confirmed or refunded.
drop policy if exists "bookings public insert" on bookings;
create policy "bookings public insert" on bookings
  for insert with check (
    booking_status = 'new'
    and coalesce(payment_status, 'unpaid') = 'unpaid'
    and amount_paid is null
    and paid_at is null
    and refunded_amount is null
    and refunded_at is null
    and stripe_session_id is null
    and confirmation_sent_at is null
  );
