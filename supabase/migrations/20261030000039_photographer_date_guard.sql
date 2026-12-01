-- Prevent assigning a photographer to two non-cancelled events on one date.
-- Existing assignments are not changed. Serialize checks per photographer.
create or replace function public.guard_photographer_assignment_date()
returns trigger language plpgsql security definer set search_path = '' as $$
declare target_date date; target_status text;
begin
  if new.assignment_role <> 'photographer' then return new; end if;
  select event_date, status into target_date, target_status from public.bookings where id = new.booking_id for share;
  if not found or target_status = 'Cancelled' then return new; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.team_member_id::text, 22903));
  if exists (
    select 1 from public.booking_assignments a join public.bookings b on b.id = a.booking_id
    where a.team_member_id = new.team_member_id and a.assignment_role = 'photographer'
      and a.booking_id <> new.booking_id and b.event_date = target_date and b.status <> 'Cancelled'
  ) then raise exception 'This photographer is already assigned to another booking on this date.'; end if;
  return new;
end;
$$;

create or replace function public.guard_photographer_booking_date()
returns trigger language plpgsql security definer set search_path = '' as $$
declare member_id uuid;
begin
  if new.status = 'Cancelled' or (new.event_date is not distinct from old.event_date and old.status <> 'Cancelled') then return new; end if;
  for member_id in select a.team_member_id from public.booking_assignments a where a.booking_id = new.id and a.assignment_role = 'photographer' order by a.team_member_id loop
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(member_id::text, 22903));
    if exists (
      select 1 from public.booking_assignments a join public.bookings b on b.id = a.booking_id
      where a.team_member_id = member_id and a.assignment_role = 'photographer'
        and a.booking_id <> new.id and b.event_date = new.event_date and b.status <> 'Cancelled'
    ) then raise exception 'This photographer is already assigned to another booking on this date.'; end if;
  end loop;
  return new;
end;
$$;

drop trigger if exists photographer_assignment_date_guard on public.booking_assignments;
create trigger photographer_assignment_date_guard before insert or update of booking_id, team_member_id, assignment_role
on public.booking_assignments for each row execute function public.guard_photographer_assignment_date();
drop trigger if exists photographer_booking_date_guard on public.bookings;
create trigger photographer_booking_date_guard before update of event_date, status
on public.bookings for each row execute function public.guard_photographer_booking_date();
