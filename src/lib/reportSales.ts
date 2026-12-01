type Booking = { id: string; status: string; total_amount: number };
type Payment = { booking_id: string; amount: number; status: string };

// Balances represent amounts still owed on non-cancelled bookings, not revenue.
export function remainingBalances(bookings: Booking[], payments: Payment[]) {
  const verifiedByBooking = new Map<string, number>();
  for (const payment of payments) {
    if (payment.status !== "Verified") continue;
    const amount = Math.round(Number(payment.amount) * 100);
    verifiedByBooking.set(payment.booking_id, (verifiedByBooking.get(payment.booking_id) ?? 0) + amount);
  }
  return bookings.filter((booking) => booking.status !== "Cancelled").reduce((sum, booking) =>
    sum + Math.max(Math.round(Number(booking.total_amount) * 100) - (verifiedByBooking.get(booking.id) ?? 0), 0), 0) / 100;
}
