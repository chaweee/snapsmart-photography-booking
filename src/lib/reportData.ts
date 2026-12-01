import { supabase } from "./supabase";

export type ReportBooking = { id: string; client_name: string; event_type: string; event_date: string; start_time: string | null; status: string; total_amount: number; package_snapshot: { name?: string } | null; package_id: string | null; booking_source: string | null };
export type ReportPayment = { id: string; booking_id: string; amount: number; status: string };
export type ReportRefund = { booking_id: string; refund_amount: number; status: string };
export type ReportData = { period: string; bookings: ReportBooking[]; payments: ReportPayment[]; refunds: ReportRefund[] };

export async function loadReport(period: string, start: string, end: string): Promise<ReportData> {
  const pageSize = 500;
  const bookings: ReportBooking[] = [];
  for (let offset = 0; ; offset += pageSize) {
    let query = supabase.from("bookings").select("id, client_name, event_type, event_date, start_time, status, total_amount, package_snapshot, package_id, booking_source").eq("is_test", false);
    if (start) query = query.gte("event_date", start).lt("event_date", end);
    const { data, error } = await query.order("id").range(offset, offset + pageSize - 1);
    if (error) throw error;
    bookings.push(...(data as ReportBooking[]));
    if (data.length < pageSize) break;
  }
  const payments: ReportPayment[] = [];
  const refunds: ReportRefund[] = [];
  for (let startIndex = 0; startIndex < bookings.length; startIndex += 100) {
    const ids = bookings.slice(startIndex, startIndex + 100).map((booking) => booking.id);
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase.from("payments").select("id, booking_id, amount, status").in("booking_id", ids).order("id").range(offset, offset + pageSize - 1);
      if (error) throw error;
      payments.push(...(data as ReportPayment[]));
      if (data.length < pageSize) break;
    }
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase.from("booking_cancellations").select("booking_id, refund_amount, status").in("booking_id", ids).in("status", ["refund_sent", "received"]).order("booking_id").range(offset, offset + pageSize - 1);
      if (error) throw new Error(`Could not load refund totals: ${error.message}`);
      refunds.push(...(data as ReportRefund[]));
      if (data.length < pageSize) break;
    }
  }
  return { period, bookings, payments, refunds };
}
