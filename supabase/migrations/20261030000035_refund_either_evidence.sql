-- An admin may record a manual refund with a reference, a proof image, or both.
create or replace function public.record_cancellation_refund(p_booking_id uuid, p_reference text, p_proof_path text)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.booking_cancellations%rowtype; b public.bookings%rowtype; reference_value text := nullif(trim(p_reference), ''); proof_value text := nullif(trim(p_proof_path), '');
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  select * into b from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'Booking not found.'; end if;
  select * into c from public.booking_cancellations where booking_id = p_booking_id for update;
  if found and c.status in ('refund_sent', 'received') and c.refund_reference is not distinct from reference_value and c.refund_proof_path is not distinct from proof_value then return; end if;
  if not found or c.status <> 'approved' or b.status not in ('Confirmed', 'Cancelled') then raise exception 'Refund or booking status changed. Check before retrying.'; end if;
  if exists (select 1 from public.payments where booking_id = p_booking_id and status = 'For Verification')
    or c.verified_amount <> (select coalesce(sum(amount), 0) from public.payments where booking_id = p_booking_id and status = 'Verified') then
    raise exception 'Payments changed or await review. Contact an administrator before recording this refund.';
  end if;
  if length(coalesce(reference_value, '')) > 150 then raise exception 'Transfer reference is too long.'; end if;
  if c.refund_amount > 0 and reference_value is null and proof_value is null then raise exception 'Provide a transfer reference or upload proof.'; end if;
  if proof_value is not null and (proof_value not like (select auth.uid())::text || '/%' or not exists (select 1 from storage.objects where bucket_id = 'refund-files' and name = proof_value)) then raise exception 'Refund proof is unavailable or does not belong to this admin.'; end if;
  update public.booking_cancellations set status = 'refund_sent', refund_reference = reference_value, refund_proof_path = proof_value, refund_sent_at = now() where booking_id = p_booking_id;
  if b.status = 'Confirmed' then update public.bookings set status = 'Cancelled' where id = p_booking_id; end if;
  insert into public.notifications (recipient_id, booking_id, title, message, type) values (c.client_id, p_booking_id,
    case when c.refund_amount > 0 then 'Refund marked as sent' else 'Cancellation completed' end,
    case when c.refund_amount > 0 then 'Open My Bookings for transfer details and check your receiving account.' else 'Your cancellation is complete. Open My Bookings for details.' end, 'cancellation');
end;
$$;

create or replace function public.refund_completion_flow_version()
returns integer language sql stable security definer set search_path = '' as $$ select 2 $$;
