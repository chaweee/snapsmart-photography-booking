-- Approval is an internal review step. The booking is cancelled only when the
-- manual refund (or zero-refund outcome) has been recorded. No rows are backfilled.
create or replace function public.review_booking_cancellation(p_booking_id uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.booking_cancellations%rowtype; b public.bookings%rowtype;
begin
  if not public.is_admin() or p_approve is null then raise exception 'Admin review required.'; end if;
  select * into b from public.bookings where id = p_booking_id for update;
  select * into c from public.booking_cancellations where booking_id = p_booking_id for update;
  if found and ((p_approve and c.status in ('approved', 'refund_sent', 'received')) or (not p_approve and c.status = 'rejected')) then return; end if;
  if not found or c.status <> 'requested' or b.status <> 'Confirmed' then raise exception 'Request or booking status changed. Refresh before retrying.'; end if;
  if exists (select 1 from public.payments where booking_id = p_booking_id and status = 'For Verification')
    or c.verified_amount <> (select coalesce(sum(amount), 0) from public.payments where booking_id = p_booking_id and status = 'Verified') then
    raise exception 'Payments changed or await review. Contact an administrator before processing this request.';
  end if;
  update public.booking_cancellations set status = case when p_approve then 'approved' else 'rejected' end, reviewed_by = (select auth.uid()), reviewed_at = now() where booking_id = p_booking_id;
  if not p_approve then
    insert into public.notifications (recipient_id, booking_id, title, message, type) values (c.client_id, p_booking_id,
      'Cancellation request declined', 'Open My Bookings for details. Contact the studio if you have questions.', 'cancellation');
  end if;
end;
$$;

create or replace function public.refund_completion_flow_version()
returns integer language sql stable security definer set search_path = '' as $$ select 1 $$;
revoke all on function public.refund_completion_flow_version() from public;
grant execute on function public.refund_completion_flow_version() to authenticated;

create or replace function public.record_cancellation_refund(p_booking_id uuid, p_reference text, p_proof_path text)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.booking_cancellations%rowtype; b public.bookings%rowtype;
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  select * into b from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'Booking not found.'; end if;
  select * into c from public.booking_cancellations where booking_id = p_booking_id for update;
  if found and c.status in ('refund_sent', 'received') and c.refund_reference is not distinct from nullif(trim(p_reference),'') and c.refund_proof_path is not distinct from nullif(p_proof_path,'') then return; end if;
  if not found or c.status <> 'approved' or b.status not in ('Confirmed', 'Cancelled') then raise exception 'Refund or booking status changed. Check before retrying.'; end if;
  if exists (select 1 from public.payments where booking_id = p_booking_id and status = 'For Verification')
    or c.verified_amount <> (select coalesce(sum(amount), 0) from public.payments where booking_id = p_booking_id and status = 'Verified') then
    raise exception 'Payments changed or await review. Contact an administrator before recording this refund.';
  end if;
  if c.refund_amount > 0 and (length(trim(coalesce(p_reference,''))) = 0 or p_proof_path not like (select auth.uid())::text || '/%' or not exists (select 1 from storage.objects where bucket_id = 'refund-files' and name = p_proof_path)) then raise exception 'Provide a transfer reference and upload proof.'; end if;
  update public.booking_cancellations set status = 'refund_sent', refund_reference = nullif(trim(p_reference),''), refund_proof_path = nullif(p_proof_path,''), refund_sent_at = now() where booking_id = p_booking_id;
  if b.status = 'Confirmed' then update public.bookings set status = 'Cancelled' where id = p_booking_id; end if;
  insert into public.notifications (recipient_id, booking_id, title, message, type) values (c.client_id, p_booking_id,
    case when c.refund_amount > 0 then 'Refund marked as sent' else 'Cancellation completed' end,
    case when c.refund_amount > 0 then 'Open My Bookings to view the transfer proof and check your receiving account.' else 'Your cancellation is complete. Open My Bookings for details.' end, 'cancellation');
end;
$$;
