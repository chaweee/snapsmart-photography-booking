# Cancellation, refunds, and date availability — implementation plan

Status: design only. This document does not change booking availability, agreements, payments, or notifications.

## Client experience

- Show cancellation details in My Bookings inside the selected booking. Allow eligible clients to submit a cancellation request with a reason and a private refund QR image. A request is not itself an approval or proof of a refund.
- Show request status, verified paid amount, fee, refundable amount, and the admin's refund proof when available. Notify the client in-app when the request is decided and when an admin records that a refund was sent. The notification should link to My Bookings, not contain payment details or file URLs.
- If offered, client confirmation of receipt is distinct from an admin recording that a transfer was sent. Neither a QR code nor an uploaded screenshot independently proves funds arrived.

## Admin experience

- Show requests on the related admin booking, including the client's reason and private QR, verified payment total, relevant verification timestamp, request timestamp, fee and refund amount. Admin reviews the request before cancelling the booking.
- Refunds are manual. Record the transfer reference and upload a private proof before marking a refund sent. Handle a zero refund without requiring a transfer or proof. Prevent duplicate requests, duplicate refunds and invalid status transitions on the server.
- Keep cancellation and refund records/audit events separate from payment records. Do not rewrite historical signed agreements, payment amounts, or verification timestamps.

## Proposed policy

- A request submitted within 72 hours after the required down payment is fully verified has no cancellation fee. After 72 hours, the fee is the lesser of PHP 1,000 and the verified amount; refund cannot be negative. Server time at request submission determines the deadline. For partial payments, the clock starts when their verified total first reaches the required down payment, not when the first payment is verified.
- Requests before verification and cancellations after an event require defined handling before implementation. The refund calculation must account for all verified payments without counting a payment twice.
- Existing signed terms say the deposit is non-refundable. New policy and agreement version must be reviewed before use; preserve historical signed terms and do not assume changes apply retroactively.

## Data and security requirements

- Use server-enforced ownership/admin authorization and transactional operations; private storage must restrict QR and refund proof reads to the booking owner and authorized admins. No public URLs or staff access. Validate file types and sizes, avoid sensitive data in notification text, and define retention and cleanup.
- Capture authoritative request time, policy version, payment basis, deadline, computed fee, review decision, transfer record, and actors. Do not assume the presence of a transfer proof proves receipt.
- Test authorization, 72-hour boundary, retries, concurrent reviews, partial/multiple payments, zero refund, upload failures, notification delivery and historic agreements in an isolated test environment before deployment.

## One booking per day

- Pending, awaiting verification, payment insufficient, confirmed and completed real bookings block a date; cancelled bookings do not. Client cancellation requests continue blocking until approved. Test bookings should not block real availability.
- Expose only unavailable dates, not booking details, to clients. Enforce concurrency at the database, including online and walk-in submissions and status changes. Check existing duplicate dates first without deleting or modifying records; plan a safe migration if conflicts exist.
- The UI needs to recheck availability before payment-proof upload and handle a date being taken concurrently. A last-minute conflict can still occur; clearly warn clients to contact the studio if payment was already sent. Do not apply the schema changes to production without approval.
