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
