-- Enforce one active real booking per day without changing existing bookings.
-- Existing duplicate dates remain untouched; new conflicting writes are rejected.
create or replace function public.guard_booking_date()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.is_test or new.status = 'Cancelled' then return new; end if;
  if tg_op = 'UPDATE' and new.event_date is not distinct from old.event_date
    and new.is_test is not distinct from old.is_test and old.status <> 'Cancelled' then
    return new;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('booking-date:' || new.event_date::text, 0));
  if exists (select 1 from public.bookings b where b.event_date = new.event_date
    and not b.is_test and b.status <> 'Cancelled' and b.id <> new.id) then
    raise exception 'This event date is no longer available. Please choose another date.' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_booking_date on public.bookings;
create trigger guard_booking_date before insert or update of event_date, status, is_test
on public.bookings for each row execute function public.guard_booking_date();

-- Availability exposes dates only, never client or booking information.
create or replace function public.unavailable_booking_dates(p_start date, p_end date)
returns table(event_date date) language sql stable security definer set search_path = '' as $$
  select distinct b.event_date from public.bookings b
  where b.event_date >= p_start and b.event_date < p_end
    and not b.is_test and b.status <> 'Cancelled'
    and p_end > p_start and p_end <= p_start + 370;
$$;
revoke all on function public.unavailable_booking_dates(date, date) from public;
grant execute on function public.unavailable_booking_dates(date, date) to anon, authenticated;
