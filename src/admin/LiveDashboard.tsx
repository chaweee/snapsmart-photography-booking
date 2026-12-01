import { useEffect, useMemo, useState } from "react";
import { loadReport, type ReportData } from "../lib/reportData";
import "./Admin.css";
import "./LiveDashboard.css";
import Pagination from "../components/Pagination";
import { BookingStatusPanel, PackageDemandPanel } from "./DashboardBreakdown";
import { PAGE_SIZE, clampPage } from "../lib/pagination";
import { periodRange, type PeriodKind } from "../lib/reportPeriod";
import { remainingBalances } from "../lib/reportSales";

const peso = (amount: number) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", maximumFractionDigits: 2 }).format(amount);
const safeCsv = (value: string | number) => {
  const text = String(value);
  const safe = /^[\s]*[=+\-@]/.test(text) || (text.length > 0 && text.charCodeAt(0) < 32) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

export default function LiveDashboard() {
  const [periodKind, setPeriodKind] = useState<PeriodKind>("all");
  const [periodDate, setPeriodDate] = useState(() => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()));
  const range = periodRange(periodKind, periodDate);
  const period = range.key;
  const [page, setPage] = useState(1);
  const [sourceFilter, setSourceFilter] = useState<"all" | "walk_in" | "online">("all");
  const [report, setReport] = useState<ReportData | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    if (period === "invalid") return;
    void loadReport(period, range.start, range.end).then((result) => { if (active) { setReport(result); setError(""); } }).catch((failure: unknown) => { if (active) { setReport(null); setError(failure instanceof Error ? failure.message : "Unable to load the report."); } });
    return () => { active = false; };
  }, [period, range.start, range.end, retry]);

  const ready = report?.period === period && !error;
  const summary = useMemo(() => {
    const bookings = ready ? report.bookings : [];
    const payments = ready ? report.payments : [];
    const refunds = ready ? report.refunds : [];
    const statusCounts = new Map<string, number>();
    const packageCounts = new Map<string, number>();
    for (const booking of bookings) {
      statusCounts.set(booking.status, (statusCounts.get(booking.status) ?? 0) + 1);
      const name = booking.package_snapshot?.name || booking.package_id || "Unspecified";
      packageCounts.set(name, (packageCounts.get(name) ?? 0) + 1);
    }
    const verifiedCents = payments.filter((payment) => payment.status === "Verified").reduce((sum, payment) => sum + Math.round(Number(payment.amount) * 100), 0);
    const refundedCents = refunds.reduce((sum, refund) => sum + Math.round(Number(refund.refund_amount) * 100), 0);
    const verified = verifiedCents / 100;
    const refunded = refundedCents / 100;
    const net = (verifiedCents - refundedCents) / 100;
    const pending = payments.filter((payment) => payment.status === "For Verification");
    const total = bookings.reduce((sum, booking) => sum + Number(booking.total_amount), 0);
    const balance = remainingBalances(bookings, payments);
    return { bookings, payments, verified, refunded, net, pending, total, balance, statusCounts: [...statusCounts], packageCounts: [...packageCounts].sort((a, b) => b[1] - a[1]) };
  }, [ready, report]);

  // The table filter applies only to the booking list; CSV and dashboard totals use all bookings.
  // Rows on other table pages are shown when printing the filtered list.
  const sortedBookings = useMemo(() => [...summary.bookings].sort((a, b) => a.event_date.localeCompare(b.event_date)), [summary.bookings]);
  const filteredBookings = useMemo(() => sourceFilter === "all" ? sortedBookings : sortedBookings.filter((booking) => booking.booking_source === sourceFilter), [sortedBookings, sourceFilter]);
  const tablePage = clampPage(page, filteredBookings.length);

  const periodLabel = range.label;
  const cards = [
    { label: "Bookings", value: String(summary.bookings.length), note: "Events in the selected period" },
    { label: "Verified payments", value: peso(summary.verified), note: "For these bookings, at any date" },
    { label: "For verification", value: String(summary.pending.length), note: "Payment records awaiting review" },
    { label: "Confirmed events", value: String(summary.bookings.filter((booking) => booking.status === "Confirmed").length), note: "Confirmed events in this period" },
  ];

  function exportReport() {
    if (!ready) return;
    const rows: (string | number)[][] = [
      ["SNAPSMART DASHBOARD REPORT"], ["Event period", periodLabel], ["Generated", new Date().toLocaleString()],
      ["Scope", "Test bookings excluded. Payments and recorded refunds relate to bookings in the selected event period, regardless of transaction date."], [],
      ["SUMMARY"], ["Metric", "Value"],
      ["Bookings", summary.bookings.length], ["Verified payments (PHP)", summary.verified],
      ["Recorded refunds (PHP)", summary.refunded], ["Net payments after refunds (PHP)", summary.net],
      ["Payments for verification", summary.pending.length],
      ["Confirmed events", summary.bookings.filter((booking) => booking.status === "Confirmed").length],
      ["Booked value incl. cancelled (PHP)", summary.total], ["Remaining balance excluding cancelled (PHP)", summary.balance], [],
      ["BOOKING STATUS"], ["Status", "Bookings"], ...summary.statusCounts, [],
      ["PACKAGE DEMAND"], ["Package", "Bookings"], ...summary.packageCounts, [],
      ["BOOKING LIST"],
      ["Booking ID", "Client", "Event", "Event date", "Start time", "Package", "Status", "Booked amount"],
      ...sortedBookings.map((booking) => [booking.id, booking.client_name, booking.event_type, booking.event_date, booking.start_time ?? "", booking.package_snapshot?.name || booking.package_id || "Unspecified", booking.status, Number(booking.total_amount)]),
    ];
    const blob = new Blob(["\uFEFF", rows.map((row) => row.map(safeCsv).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a"); link.href = url; link.download = `SnapSmart-summary-${period.replaceAll(":", "-")}.csv`; document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <section className="live-dashboard dashboard-print-area">
    <header className="live-dashboard-header"><div><p>HELLO, ADMIN · BUSINESS OVERVIEW</p><h2>Admin dashboard</h2><span>A clear view of your bookings and payments.</span><p className="live-print-only">Report period: {periodLabel}</p></div><div className="live-dashboard-toolbar"><div className="live-dashboard-controls dashboard-print-hidden"><label>Period<select value={periodKind} onChange={(event) => { setPeriodKind(event.target.value as PeriodKind); setPage(1); }}><option value="all">All dates</option><option value="day">Day</option><option value="week">Week</option><option value="month">Month</option><option value="year">Year</option></select></label>{periodKind !== "all" && <label>Choose date<input type="date" min="2000-01-01" max="9998-12-31" value={periodDate} onChange={(event) => { setPeriodDate(event.target.value); setPage(1); }} /></label>}<button type="button" disabled={!ready} title={`Export: ${periodLabel}`} onClick={exportReport}>Export CSV</button><button type="button" disabled={!ready} title={`Print: ${periodLabel}`} onClick={() => window.print()}>Print / save PDF</button></div></div></header>
    {period === "invalid" ? <p role="alert">Choose a valid date to view the report.</p> : error ? <div className="live-dashboard-error" role="alert">Could not load dashboard: {error} <button type="button" onClick={() => { setError(""); setReport(null); setRetry((value) => value + 1); }}>Try again</button></div> : !ready ? <p role="status">Loading dashboard...</p> : <>
      <div className="live-period"><div><span>EVENT PERIOD</span><strong>{periodLabel}</strong></div><p>Weeks run Monday to Sunday. Payments and refunds are associated with bookings in this event period, regardless of transaction date.</p></div>
      <div className="live-dashboard-cards">{cards.map((card) => <article key={card.label}><span>{card.label}</span><strong>{card.value}</strong><p>{card.note}</p></article>)}</div>
      <section className="live-dashboard-panel live-refund-summary"><div className="live-refund-heading"><span>PAYMENT SUMMARY</span><h3>Refunds &amp; net payments</h3><p>For bookings in the selected event period, regardless of payment or refund date.</p></div><div className="live-refund-metrics"><div><span>Recorded refunds</span><strong>{peso(summary.refunded)}</strong><small>Refunds marked as sent by admin</small></div><div><span>Net payments</span><strong>{peso(summary.net)}</strong><small>Verified payments minus recorded refunds</small></div></div></section>
      <section className="live-dashboard-panel live-refund-summary"><div className="live-refund-heading"><span>SALES SUMMARY</span><h3>Booked value, payments &amp; balances</h3><p>Bookings by event date; associated payments are included regardless of payment date.</p></div><div className="live-refund-metrics"><div><span>Booked value</span><strong>{peso(summary.total)}</strong><small>Includes cancelled bookings; not revenue</small></div><div><span>Verified payments</span><strong>{peso(summary.verified)}</strong><small>Before recorded refunds</small></div><div><span>Remaining balances</span><strong>{peso(summary.balance)}</strong><small>Excludes cancelled bookings; based on verified payments</small></div></div></section>
      <div className="live-dashboard-grid">
        <BookingStatusPanel statusCounts={summary.statusCounts} total={summary.bookings.length} periodLabel={periodLabel} pendingPayments={summary.pending.length} />
        <PackageDemandPanel packageCounts={summary.packageCounts} total={summary.bookings.length} />
        <section className="live-dashboard-panel live-dashboard-wide"><div className="live-panel-heading"><div><span>{periodKind === "all" ? "ALL EVENTS" : "EVENTS IN SELECTED PERIOD"}</span><h3>Scheduled bookings</h3></div><strong>{filteredBookings.length} bookings</strong></div><div className="live-booking-filter dashboard-print-hidden"><label htmlFor="booking-source-filter">Booking type</label><select id="booking-source-filter" value={sourceFilter} onChange={(event) => { setSourceFilter(event.target.value as "all" | "walk_in" | "online"); setPage(1); }}><option value="all">All bookings</option><option value="walk_in">Walk-in bookings</option><option value="online">Online bookings</option></select><span>Filters this list only; dashboard totals and CSV include all booking types.</span></div><p className="live-print-only">Booking list: {sourceFilter === "all" ? "All bookings" : sourceFilter === "walk_in" ? "Walk-in bookings" : "Online bookings"}</p>{filteredBookings.length ? <div className="live-table-wrap"><table><thead><tr><th>Date</th><th>Client</th><th>Event</th><th>Package</th><th>Status</th></tr></thead><tbody>{filteredBookings.map((booking, index) => <tr key={booking.id} className={Math.floor(index / PAGE_SIZE) + 1 === tablePage ? undefined : "live-row-offpage"}><td>{booking.event_date}</td><td>{booking.client_name}</td><td>{booking.event_type}</td><td>{booking.package_snapshot?.name || booking.package_id || "Unspecified"}</td><td>{booking.status}</td></tr>)}</tbody></table></div> : <p className="live-empty">No bookings match this filter.</p>}<Pagination page={tablePage} total={filteredBookings.length} onChange={setPage} itemLabel="bookings" /></section>
      </div>
    </>}
  </section>;
}
