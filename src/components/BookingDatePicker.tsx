import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import "./BookingDatePicker.css";

const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export default function BookingDatePicker() {
  const [month, setMonth] = useState(() => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), 1); });
  const [chosen, setChosen] = useState("");
  const [unavailable, setUnavailable] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const calendar = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    let active = true;
    const start = dateKey(month);
    const end = dateKey(new Date(month.getFullYear(), month.getMonth() + 1, 1));
    void supabase.rpc("unavailable_booking_dates", { p_start: start, p_end: end }).then(({ data, error: failure }) => {
      if (!active) return;
      if (failure) { setError("Availability could not be loaded. Please try again."); setUnavailable([]); }
      else { setError(""); setUnavailable((data ?? []).map((item: { event_date: string }) => item.event_date)); }
      setLoading(false);
    });
    return () => { active = false; };
  }, [month, retry]);

  function changeMonth(offset: number) {
    setLoading(true); setError("");
    setMonth(new Date(month.getFullYear(), month.getMonth() + offset, 1));
  }

  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  return <div className="booking-date-picker">
    <span className="booking-date-label">Event Date</span><input name="eventDate" type="hidden" value={chosen} />
    <details ref={calendar} className="booking-date-dropdown"><summary>{chosen || "Choose an event date"}<span aria-hidden="true">▾</span></summary><div className="booking-date-calendar">
    <div className="booking-date-header"><button type="button" onClick={() => changeMonth(-1)} aria-label="Previous month">←</button><strong>{month.toLocaleDateString("en-PH", { month: "long", year: "numeric" })}</strong><button type="button" onClick={() => changeMonth(1)} aria-label="Next month">→</button></div>
    <div className="booking-date-grid">{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => <span key={day}>{day}</span>)}{Array.from({ length: month.getDay() }, (_, index) => <span key={`empty-${index}`} />)}{Array.from({ length: days }, (_, index) => { const day = index + 1; const key = dateKey(new Date(month.getFullYear(), month.getMonth(), day)); const booked = unavailable.includes(key); return <button key={key} type="button" disabled={loading || !!error || booked} aria-label={`${key}${booked ? ", unavailable" : ""}`} aria-pressed={chosen === key} className={`${booked ? "is-booked " : ""}${chosen === key ? "is-selected" : ""}`} onClick={() => { setChosen(key); if (calendar.current) calendar.current.open = false; }}>{day}</button>; })}</div>
    {loading ? <small role="status">Checking availability…</small> : error ? <small role="alert">{error} <button type="button" onClick={() => { setLoading(true); setRetry((value) => value + 1); }}>Retry</button></small> : <small>Unavailable dates are crossed out. Availability can change before booking is saved.</small>}</div></details>
  </div>;
}
