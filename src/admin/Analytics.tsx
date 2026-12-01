import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BookingStatusPanel, PackageDemandPanel } from "./DashboardBreakdown";
import { loadReport, type ReportData } from "../lib/reportData";
import { periodRange, type PeriodKind } from "../lib/reportPeriod";
import { remainingBalances } from "../lib/reportSales";
import "./LiveDashboard.css";
import "./Analytics.css";

const money = (amount: number) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", maximumFractionDigits: 2 }).format(amount);

export default function Analytics() {
  const [kind, setKind] = useState<PeriodKind>("all");
  const [date, setDate] = useState(() => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()));
  const [report, setReport] = useState<ReportData | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const range = periodRange(kind, date);

  useEffect(() => {
    if (range.key === "invalid") return;
    let active = true;
    void loadReport(range.key, range.start, range.end).then((result) => { if (active) { setReport(result); setError(""); } }).catch((failure: unknown) => { if (active) { setReport(null); setError(failure instanceof Error ? failure.message : "Could not load analytics."); } });
    return () => { active = false; };
  }, [range.key, range.start, range.end, retry]);

  const ready = report?.period === range.key && !error;
  const summary = useMemo(() => {
    const bookings = ready ? report.bookings : [];
    const payments = ready ? report.payments : [];
    const statuses = new Map<string, number>();
    const packages = new Map<string, number>();
    const trend = new Map<string, number>();
    const events = new Map<string, number>();
    for (const booking of bookings) {
      statuses.set(booking.status, (statuses.get(booking.status) ?? 0) + 1);
      const name = booking.package_snapshot?.name || booking.package_id || "Unspecified";
      packages.set(name, (packages.get(name) ?? 0) + 1);
      const key = kind === "all" || kind === "year" ? booking.event_date.slice(0, 7) : booking.event_date;
      trend.set(key, (trend.get(key) ?? 0) + 1);
      const event = booking.event_type || "Unspecified";
      events.set(event, (events.get(event) ?? 0) + 1);
    }
    const verified = payments.filter((payment) => payment.status === "Verified").reduce((sum, payment) => sum + Math.round(Number(payment.amount) * 100), 0) / 100;
    return { bookings, verified, balance: remainingBalances(bookings, payments), booked: bookings.reduce((sum, booking) => sum + Number(booking.total_amount), 0), pending: payments.filter((payment) => payment.status === "For Verification").length, statuses: [...statuses], packages: [...packages].sort((a, b) => b[1] - a[1]), trend: [...trend].sort(([a], [b]) => a.localeCompare(b)), events: [...events].sort((a, b) => b[1] - a[1]) };
  }, [ready, report, kind]);
  const maxTrend = Math.max(1, ...summary.trend.map(([, count]) => count));
  const maxEvents = Math.max(1, ...summary.events.map(([, count]) => count));

  return <section className="analytics-page">
    <header className="analytics-header"><div><p>STUDIO INSIGHTS</p><h2>Analytics <em>&amp; trends.</em></h2><span>See the stories behind your bookings and payments.</span></div><Link to="/admin" className="analytics-report-link">View reports &amp; exports <span aria-hidden="true">↗</span></Link></header>
    <div className="analytics-filter"><div><span>EXPLORING</span><strong>{range.label}</strong><small>Based on event dates · Test bookings excluded</small></div><div className="analytics-filter-controls"><label>Period<select value={kind} onChange={(event) => { setError(""); setKind(event.target.value as PeriodKind); }}><option value="all">All dates</option><option value="day">Day</option><option value="week">Week</option><option value="month">Month</option><option value="year">Year</option></select></label>{kind !== "all" && <label>Choose date<input type="date" min="2000-01-01" max="9998-12-31" value={date} onChange={(event) => { setError(""); setDate(event.target.value); }} /></label>}</div></div>
    {range.key === "invalid" ? <p role="alert">Choose a valid date to view analytics.</p> : error ? <div className="analytics-message" role="alert">Could not load analytics: {error} <button type="button" onClick={() => { setError(""); setRetry((value) => value + 1); }}>Try again</button></div> : !ready ? <p className="analytics-message" role="status">Loading analytics…</p> : <>
      <div className="analytics-kpis"><article><span>BOOKINGS</span><strong>{summary.bookings.length}</strong><small>Scheduled in this period</small></article><article><span>BOOKED VALUE</span><strong>{money(summary.booked)}</strong><small>Includes cancelled · not revenue</small></article><article><span>VERIFIED PAYMENTS</span><strong>{money(summary.verified)}</strong><small>Before refunds · any payment date</small></article><article><span>REMAINING BALANCE</span><strong>{money(summary.balance)}</strong><small>Non-cancelled bookings only</small></article></div>
      <div className="analytics-grid"><section className="analytics-card analytics-trend"><div className="analytics-card-heading"><div><span>BOOKING ACTIVITY</span><h3>Events over time</h3><p>Bookings grouped by event {kind === "all" || kind === "year" ? "month" : "date"}. Only periods with bookings are shown.</p></div><strong>{summary.bookings.length} total</strong></div>{summary.trend.length === 0 ? <p className="analytics-empty">No bookings in this period yet.</p> : <div className="analytics-chart-scroll"><div className="analytics-bars" role="img" aria-label={`Events over time: ${summary.trend.map(([label, count]) => `${label}: ${count}`).join(", ")}`}>{summary.trend.map(([label, count]) => <div className="analytics-bar-column" key={label}><strong>{count}</strong><div className="analytics-bar-track"><div style={{ height: `${(count / maxTrend) * 100}%` }} /></div><span>{label}</span></div>)}</div></div>}</section>
        <section className="analytics-card"><div className="analytics-card-heading"><div><span>WHAT WE CAPTURE</span><h3>Event types</h3><p>Share of bookings by event type.</p></div></div>{summary.events.length === 0 ? <p className="analytics-empty">Event types will appear here when bookings are available.</p> : <ul className="analytics-event-list">{summary.events.map(([name, count]) => <li key={name}><div><span>{name}</span><strong>{count} <small>· {Math.round(count / summary.bookings.length * 100)}%</small></strong></div><div className="analytics-event-track"><i style={{ width: `${count / maxEvents * 100}%` }} /></div></li>)}</ul>}</section>
        <BookingStatusPanel statusCounts={summary.statuses} total={summary.bookings.length} periodLabel={range.label} pendingPayments={summary.pending} />
        <PackageDemandPanel packageCounts={summary.packages} total={summary.bookings.length} />
      </div>
      <p className="analytics-scope">Figures use bookings in the selected event period. Verified payments are linked to those bookings, regardless of when payment was made; refunded amounts are not deducted from this payment figure. See Reports for refunds and net payments.</p>
    </>}
  </section>;
}
