-- Payment and event completion are separate: wait until the day after the
-- event in Manila and require the entire booking amount to be verified.
create or replace function public.complete_paid_past_events()
returns integer language plpgsql security definer set search_path = '' as $$
declare completed_count integer;
begin
  update public.bookings b set status = 'Completed'
  where b.status = 'Confirmed'
    and not b.is_test
    and b.event_date < (now() at time zone 'Asia/Manila')::date
    and b.total_amount > 0
    and (select coalesce(sum(p.amount), 0) from public.payments p where p.booking_id = b.id and p.status = 'Verified') >= b.total_amount
    and not exists (select 1 from public.booking_cancellations c where c.booking_id = b.id and c.status in ('requested', 'approved'));
  get diagnostics completed_count = row_count;
  return completed_count;
end;
$$;
revoke all on function public.complete_paid_past_events() from public, anon, authenticated;

-- The existing project uses pg_cron for scheduled deliverables notifications.
select cron.schedule('snapsmart-complete-paid-past-events', '*/15 * * * *', 'select public.complete_paid_past_events();');
