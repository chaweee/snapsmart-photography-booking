-- New signing material only. Existing signed snapshots are never updated.
create or replace function public.agreement_signing_material(p_booking_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
  terms constant text := $terms$1. Cancellation requests submitted within 72 hours after the required down payment is fully verified are eligible for a full refund of verified payments. For requests submitted after 72 hours, a cancellation fee of up to PHP 1,000 is deducted from verified payments; the fee will not exceed the amount paid. Refunds are reviewed and sent manually by the studio.

2. If the client selects the public option and gives permission, the photographer may use selected images for portfolio, promotional, and marketing purposes, both online and offline. If the client does not give permission, the event photos will remain private and will not be used for these purposes.

3. The photographer is not responsible for circumstances beyond their control that may affect coverage, including but not limited to weather conditions, venue restrictions, or client-related delays.

4. Soft copies of the edited photos will be delivered within 2 weeks after the event date. Final delivery of the completed photo album and video will be provided within 2 to 3 months, depending on the volume and complexity of the project.$terms$;
  snapshot jsonb;
begin
  if not exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'client') then raise exception 'A client account is required'; end if;
  select * into b from public.bookings where id = p_booking_id and client_id = (select auth.uid());
  if not found or b.is_test or b.status = 'Cancelled' then raise exception 'Agreement is not available for this booking'; end if;
  snapshot := jsonb_build_object('booking_id', b.id, 'client_name', b.client_name,
    'client_email', b.client_email, 'client_phone', b.client_phone, 'client_address', b.client_address,
    'package', b.package_snapshot, 'event_type', b.event_type, 'event_date', b.event_date,
    'start_time', b.start_time, 'end_time', b.end_time, 'event_location', b.event_location,
    'theme_motif', b.theme_motif, 'bride_name', b.bride_name, 'groom_name', b.groom_name,
    'notes', b.notes, 'total_amount', b.total_amount, 'required_down_payment', b.required_down_payment,
    'public_marketing_permission', (b.public_gallery_permission and b.marketing_choice_at is not null and b.marketing_choice_text = 'Allow selected photos for portfolio, promotion, and marketing, online and offline.'));
  return jsonb_build_object('version', '2026-refund-1', 'terms', terms, 'booking_snapshot', snapshot,
    'consent_text', 'I have reviewed the agreement and booking details and agree to sign electronically.');
end;
$$;
