import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import BookingCancellation from "../components/BookingCancellation";
import Pagination from "../components/Pagination";
import { clampPage, pageSlice } from "../lib/pagination";
import { supabase } from "../lib/supabase";
import "./RefundRequests.css";

type Request = { booking_id: string; status: string; requested_at: string; refund_amount: number; bookings: { client_name: string; event_type: string; other_event_type: string | null; event_date: string; start_time: string | null; booking_source: string | null; package_snapshot: { name?: string } | null; status: string; is_test: boolean; required_down_payment: number } | null };
const peso = (amount: number) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(amount);
const statusLabel: Record<string, string> = { requested: "For review", approved: "Awaiting refund", rejected: "Declined", refund_sent: "Refund sent", received: "Received" };

export default function RefundRequests({ onChanged }: { onChanged: () => void }) {
  const [params] = useSearchParams();
  const requestedBooking = params.get("booking");
  const [requests, setRequests] = useState<Request[]>([]);
  const [selected, setSelected] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState(1);

  useEffect(() => {
    let active = true;
    async function load() {
      const records: Request[] = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error: failure } = await supabase.from("booking_cancellations").select("booking_id,status,requested_at,refund_amount,bookings(client_name,event_type,other_event_type,event_date,start_time,booking_source,package_snapshot,status,is_test,required_down_payment)").order("requested_at", { ascending: false }).order("booking_id").range(offset, offset + 499);
        if (failure) throw failure;
        records.push(...(data as unknown as Request[]));
        if (data.length < 500) break;
      }
      return records;
    }
    void load().then((records) => {
      if (!active) return;
      setRequests(records); setError(""); setLoading(false);
      setSelected((previous) => requestedBooking && records.some((item) => item.booking_id === requestedBooking) ? requestedBooking : records.some((item) => item.booking_id === previous) ? previous : "");
    }).catch(() => { if (active) { setLoading(false); setError("Cancellation requests are unavailable. The refund database setup may not be installed; contact an administrator."); } });
    return () => { active = false; };
  }, [requestedBooking, revision]);

  const current = requests.find((item) => item.booking_id === selected);
  return <section id="refund-requests" className="payments-panel refund-requests"><div className="payments-toolbar"><div><span>CANCELLATIONS</span><h3>Refund requests</h3><p>Review cancellation requests and record manual refunds here.</p></div><strong>{requests.filter((item) => item.status === "requested" || item.status === "approved").length} awaiting action</strong></div>
    <div className="refund-requests-body">{loading ? <p role="status">Loading requests…</p> : error ? <p role="alert">{error} <button type="button" onClick={() => { setLoading(true); setRevision((value) => value + 1); }}>Retry</button></p> : current ? <div className="refund-request-detail"><div className="refund-detail-nav"><button type="button" className="refund-back" onClick={() => setSelected("")}>← Back to requests</button><Link to={`/admin/bookings?booking=${encodeURIComponent(current.booking_id)}`}>View booking →</Link></div><div className="refund-client-heading"><div><span>CLIENT FULL NAME</span><h4>{current.bookings?.client_name ?? "Client unavailable"}</h4><p>{current.bookings ? `${current.bookings.other_event_type || current.bookings.event_type} · ${current.bookings.event_date}${current.bookings.start_time ? ` · ${current.bookings.start_time.slice(0, 5)}` : ""}` : current.booking_id}</p><p>{current.bookings ? `${current.bookings.booking_source === "walk_in" ? "Walk-in booking" : current.bookings.booking_source === "online" ? "Online booking" : "Booking type unavailable"} · ${current.bookings.package_snapshot?.name || "Package unavailable"}` : "Booking details unavailable"}</p></div><div><span>REFUND AMOUNT</span><strong>{peso(Number(current.refund_amount))}</strong></div></div><BookingCancellation key={current.booking_id} bookingId={current.booking_id} status={current.bookings?.status ?? ""} isClient={false} isTest={!!current.bookings?.is_test} requiredDownPayment={Number(current.bookings?.required_down_payment ?? 0)} refreshBooking={() => { setRevision((value) => value + 1); onChanged(); }} /></div> : requests.length === 0 ? <p>No cancellation requests yet.</p> : <><div className="refund-request-list">{pageSlice(requests, clampPage(page, requests.length)).map((item) => <button type="button" key={item.booking_id} onClick={() => setSelected(item.booking_id)}><span><strong>{item.bookings?.client_name ?? "Client unavailable"}</strong><small>{item.bookings ? `${item.bookings.other_event_type || item.bookings.event_type} · ${item.bookings.event_date}` : item.booking_id}</small></span><span className="refund-request-meta"><strong>{peso(Number(item.refund_amount))}</strong><span className={`refund-list-status status-${item.status}`}>{statusLabel[item.status] ?? "Status unavailable"}</span><small className="refund-view-details">View details →</small></span></button>)}</div><Pagination page={clampPage(page, requests.length)} total={requests.length} onChange={setPage} itemLabel="requests" /></>}</div>
  </section>;
}
