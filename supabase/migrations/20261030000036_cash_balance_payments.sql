-- Record cash actually received after the event. No historical records are changed.
create or replace function public.list_cash_balances()
returns table (id uuid, client_name text, event_type text, event_date date, package_name text, total_amount numeric, verified_amount numeric, balance numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not public.is_admin() then raise exception 'Admin access required.'; end if;
  return query
    select b.id, b.client_name, b.event_type, b.event_date, coalesce(b.package_snapshot->>'name', b.package_id, 'Package unavailable'), b.total_amount,
      coalesce(p.verified, 0), greatest(b.total_amount - coalesce(p.verified, 0), 0)
    from public.bookings b
    left join lateral (select sum(p0.amount) as verified from public.payments p0 where p0.booking_id = b.id and p0.status = 'Verified') p on true
    where not b.is_test and b.status in ('Confirmed', 'Completed')
      and b.event_date <= (now() at time zone 'Asia/Manila')::date
      and b.total_amount > coalesce(p.verified, 0)
      and not exists (select 1 from public.booking_cancellations c where c.booking_id = b.id and c.status in ('requested', 'approved'))
    order by b.event_date desc, b.id;
end;
$$;

create or replace function public.record_cash_balance(p_payment_id uuid, p_booking_id uuid, p_amount numeric)
returns uuid language plpgsql security definer set search_path = '' as $$
declare b public.bookings%rowtype; existing public.payments%rowtype; verified numeric; actor uuid := (select auth.uid());
begin
  if actor is null or not public.is_admin() then raise exception 'Admin access required.'; end if;
  if p_payment_id is null or p_booking_id is null or p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) or p_amount > 9999999999.99 then raise exception 'Enter a valid cash amount.'; end if;
  select * into b from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'Booking not found.'; end if;
  select * into existing from public.payments where id = p_payment_id;
  if found then
    if existing.booking_id = b.id and existing.amount = p_amount and existing.method = 'Cash' and existing.status = 'Verified' and existing.verified_by = actor then return p_payment_id; end if;
    raise exception 'Payment request ID already in use.';
  end if;
  if b.is_test or b.status not in ('Confirmed', 'Completed') or b.event_date > (now() at time zone 'Asia/Manila')::date then raise exception 'Cash balance can only be recorded for a confirmed or completed event on or after its event date.'; end if;
  if exists (select 1 from public.booking_cancellations c where c.booking_id = b.id and c.status in ('requested', 'approved')) then raise exception 'This booking has a pending cancellation. Review it before recording payment.'; end if;
  if exists (select 1 from public.payments p where p.booking_id = b.id and p.status = 'For Verification') then raise exception 'Review the pending payment proof first.'; end if;
  select coalesce(sum(p.amount), 0) into verified from public.payments p where p.booking_id = b.id and p.status = 'Verified';
  if p_amount > greatest(b.total_amount - verified, 0) then raise exception 'Amount exceeds the remaining balance. Refresh and check payments.'; end if;
  insert into public.payments (id, booking_id, amount, method, status, verified_by, verified_at)
    values (p_payment_id, b.id, p_amount, 'Cash', 'Verified', actor, now());
  if b.client_id is not null then
    insert into public.notifications (recipient_id, booking_id, title, message, type)
      values (b.client_id, b.id, 'Cash payment recorded', 'The studio recorded a cash payment for your booking. Open My Bookings to review the payment record.', 'payment');
  end if;
  return p_payment_id;
end;
$$;

revoke all on function public.list_cash_balances(), public.record_cash_balance(uuid,uuid,numeric) from public, anon;
grant execute on function public.list_cash_balances(), public.record_cash_balance(uuid,uuid,numeric) to authenticated;
