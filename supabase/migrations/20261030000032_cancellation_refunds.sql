-- Cancellation requests and transfer records. Does not change existing agreements.
create table public.booking_cancellations (
  booking_id uuid primary key references public.bookings(id) on delete restrict,
  client_id uuid not null references public.profiles(id) on delete restrict,
  reason text not null check (length(trim(reason)) between 1 and 2000),
  qr_path text not null,
  requested_at timestamptz not null default now(),
  status text not null default 'requested' check (status in ('requested', 'approved', 'rejected', 'refund_sent', 'received')),
  verified_amount numeric(12,2) not null,
  verified_at timestamptz not null,
  fee numeric(12,2) not null,
  refund_amount numeric(12,2) not null,
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  refund_reference text,
  refund_proof_path text,
  refund_sent_at timestamptz,
  received_at timestamptz
);
alter table public.booking_cancellations enable row level security;
create policy cancellation_read on public.booking_cancellations for select to authenticated
  using (client_id = (select auth.uid()) or public.is_admin());
revoke insert, update, delete on public.booking_cancellations from authenticated, anon;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('refund-files', 'refund-files', false, 5242880, array['image/jpeg','image/png','image/webp']);

create policy refund_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'refund-files' and (storage.foldername(name))[1] = (select auth.uid())::text
  and array_length(storage.foldername(name), 1) = 1
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin','client'))
);
create policy refund_read on storage.objects for select to authenticated using (
  bucket_id = 'refund-files' and (public.is_admin() or (storage.foldername(name))[1] = (select auth.uid())::text
  or exists (select 1 from public.booking_cancellations c where c.refund_proof_path = name and c.client_id = (select auth.uid())))
);

create or replace function public.request_booking_cancellation(p_booking_id uuid, p_reason text, p_qr_path text)
returns void language plpgsql security definer set search_path = '' as $$
declare b public.bookings%rowtype; existing public.booking_cancellations%rowtype; total numeric; threshold_time timestamptz; requested timestamptz := now(); charge numeric;
begin
  select * into b from public.bookings where id = p_booking_id and client_id = (select auth.uid()) for update;
  if found then
    select * into existing from public.booking_cancellations where booking_id = b.id;
    if found and existing.client_id = (select auth.uid()) and existing.qr_path = p_qr_path and existing.reason = trim(coalesce(p_reason,'')) then return; end if;
  end if;
  select * into b from public.bookings where id = p_booking_id and client_id = (select auth.uid());
  if not found or b.is_test or b.status <> 'Confirmed' then raise exception 'Cancellation requests are available for confirmed client bookings only.'; end if;
  if b.event_date < (now() at time zone 'Asia/Manila')::date then raise exception 'Please contact the studio about an event that has already passed.'; end if;
  if length(trim(coalesce(p_reason,''))) not between 1 and 2000 then raise exception 'Please provide a cancellation reason.'; end if;
  if p_qr_path not like (select auth.uid())::text || '/%' or not exists (select 1 from storage.objects where bucket_id = 'refund-files' and name = p_qr_path) then raise exception 'Upload your refund QR first.'; end if;
  select coalesce(sum(amount), 0) into total from public.payments where booking_id = b.id and status = 'Verified';
  select verified_at into threshold_time from (
    select verified_at, sum(amount) over (order by verified_at, id) as running_total
    from public.payments where booking_id = b.id and status = 'Verified' and verified_at is not null
  ) p where running_total >= b.required_down_payment order by verified_at limit 1;
  if threshold_time is null then raise exception 'Verified down payment timing is unavailable. Please contact the studio.'; end if;
  charge := case when requested > threshold_time + interval '72 hours' then least(1000, total) else 0 end;
  insert into public.booking_cancellations (booking_id, client_id, reason, qr_path, requested_at, verified_amount, verified_at, fee, refund_amount)
    values (b.id, b.client_id, trim(p_reason), p_qr_path, requested, total, threshold_time, charge, total - charge);
  insert into public.notifications (recipient_id, booking_id, title, message, type)
    select id, b.id, 'Cancellation requested', 'A client requested cancellation. Review the booking details.', 'cancellation' from public.profiles where role = 'admin';
end;
$$;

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
  if p_approve then update public.bookings set status = 'Cancelled' where id = p_booking_id; end if;
  insert into public.notifications (recipient_id, booking_id, title, message, type) values (c.client_id, p_booking_id,
    case when p_approve then 'Cancellation approved' else 'Cancellation request declined' end,
    'Open My Bookings for details. Contact the studio if you have questions.', 'cancellation');
end;
$$;

create or replace function public.record_cancellation_refund(p_booking_id uuid, p_reference text, p_proof_path text)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.booking_cancellations%rowtype;
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  select * into c from public.booking_cancellations where booking_id = p_booking_id for update;
  if found and c.status in ('refund_sent', 'received') and c.refund_reference is not distinct from nullif(trim(p_reference),'') and c.refund_proof_path is not distinct from nullif(p_proof_path,'') then return; end if;
  if not found or c.status <> 'approved' then raise exception 'Refund is not awaiting transfer.'; end if;
  if c.refund_amount > 0 and (length(trim(coalesce(p_reference,''))) = 0 or p_proof_path not like (select auth.uid())::text || '/%' or not exists (select 1 from storage.objects where bucket_id = 'refund-files' and name = p_proof_path)) then raise exception 'Provide a transfer reference and upload proof.'; end if;
  update public.booking_cancellations set status = 'refund_sent', refund_reference = nullif(trim(p_reference),''), refund_proof_path = nullif(p_proof_path,''), refund_sent_at = now() where booking_id = p_booking_id;
  insert into public.notifications (recipient_id, booking_id, title, message, type) values (c.client_id, p_booking_id, case when c.refund_amount > 0 then 'Refund marked as sent' else 'Cancellation refund updated' end, 'Open My Bookings for details. Check your account to confirm receipt.', 'cancellation');
end;
$$;

revoke all on function public.request_booking_cancellation(uuid,text,text), public.review_booking_cancellation(uuid,boolean), public.record_cancellation_refund(uuid,text,text) from public;
grant execute on function public.request_booking_cancellation(uuid,text,text), public.review_booking_cancellation(uuid,boolean), public.record_cancellation_refund(uuid,text,text) to authenticated;
