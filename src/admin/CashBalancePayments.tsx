import { useEffect, useRef, useState, type FormEvent } from "react";
import { supabase } from "../lib/supabase";
import ConfirmDialog from "../components/ConfirmDialog";
import Pagination from "../components/Pagination";
import { clampPage, pageSlice } from "../lib/pagination";
import "./CashBalancePayments.css";

type Balance = { id: string; client_name: string; event_type: string; event_date: string; package_name: string; total_amount: number; verified_amount: number; balance: number };
type Attempt = { id: string; bookingId: string; amount: number; client: string };
const peso = (amount: number) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(amount);

export default function CashBalancePayments({ onRecorded }: { onRecorded: () => void }) {
  const [items, setItems] = useState<Balance[]>([]);
  const [selected, setSelected] = useState("");
  const [amount, setAmount] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmationMessage, setConfirmationMessage] = useState("");
  const [revision, setRevision] = useState(0);
  const attempt = useRef<Attempt | null>(null);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    let active = true;
    void supabase.rpc("list_cash_balances").then(({ data, error: failure }) => {
      if (!active) return;
      if (failure) setError(failure.code === "PGRST202" ? "Cash balance recording is not installed on the database yet." : `Could not load balances: ${failure.message}`);
      else { setItems((data ?? []) as Balance[]); setError(""); }
      setLoading(false);
    });
    return () => { active = false; };
  }, [revision]);

  const current = items.find((item) => item.id === selected);
  function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !current) return;
    if (!attempt.current) {
      if (!/^\d+(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0 || Math.round(Number(amount) * 100) > Math.round(Number(current.balance) * 100)) { setError("Enter an amount greater than zero and no more than the remaining balance."); return; }
      attempt.current = { id: crypto.randomUUID(), bookingId: current.id, amount: Number(amount), client: current.client_name };
    }
    setConfirmationMessage(`Confirm that ${peso(attempt.current.amount)} in cash was received from ${attempt.current.client}. This records a verified payment; it does not collect money.`);
    setError(""); setConfirmOpen(true);
  }
  async function save() {
    const request = attempt.current;
    if (!request || busy) return;
    setBusy(true); setLocked(true); setError("");
    try {
      const { data, error: failure } = await supabase.rpc("record_cash_balance", { p_payment_id: request.id, p_booking_id: request.bookingId, p_amount: request.amount });
      if (failure || data !== request.id) throw new Error(failure?.message ?? "Could not confirm that the payment was saved.");
      attempt.current = null; setLocked(false); setSelected(""); setAmount(""); setNotice(`Recorded ${peso(request.amount)} cash for ${request.client}.`); setRevision((value) => value + 1); onRecorded();
    } catch (failure) { setError(`${failure instanceof Error ? failure.message : "Could not save the payment."} Check All transactions before retrying; do not collect cash twice.`); }
    finally { setBusy(false); setConfirmOpen(false); }
  }
  function closeConfirmation() { if (!locked) attempt.current = null; setConfirmOpen(false); }

  return <section className="payments-panel cash-balance-panel"><div className="payments-toolbar"><div><span>AFTER-EVENT PAYMENTS</span><h3>Record cash balance</h3><p>Record cash received for confirmed or completed events on or after the event date.</p></div></div>
    <div className="cash-balance-body">{notice && <p className="cash-notice" role="status">{notice}</p>}{error && <p className="cash-error" role="alert">{error}</p>}
      {loading ? <p>Loading balances…</p> : current ? <><button type="button" className="cash-back" disabled={busy || locked} onClick={() => { setSelected(""); setAmount(""); setError(""); }}>← Back to balances</button><div className="cash-client"><div><span>CLIENT &amp; EVENT</span><h4>{current.client_name}</h4><p>{current.event_type} · {current.event_date} · {current.package_name}</p></div><div><span>REMAINING BALANCE</span><strong>{peso(Number(current.balance))}</strong></div></div><div className="cash-breakdown"><span>Total booking: <strong>{peso(Number(current.total_amount))}</strong></span><span>Verified payments: <strong>{peso(Number(current.verified_amount))}</strong></span></div><form onSubmit={prepare}><label>Cash received (₱)<input type="text" inputMode="decimal" value={amount} disabled={busy || locked} onChange={(event) => setAmount(event.target.value)} placeholder="Enter actual cash received" required={!locked} /><small>Partial payments are allowed; the amount cannot exceed the remaining balance.</small></label><p>Confirm the cash has actually been received. This records a payment; it does not collect money or mark the event completed.</p><button type="submit" disabled={busy}>{locked ? "Retry recording" : "Review cash payment →"}</button></form></> : items.length ? <><div className="cash-balance-list">{pageSlice(items, clampPage(page, items.length)).map((item) => <button key={item.id} type="button" onClick={() => { setSelected(item.id); setAmount(""); setError(""); setNotice(""); }}><span><strong>{item.client_name}</strong><small>{item.event_type} · {item.event_date} · {item.package_name}</small></span><span><small>REMAINING</small><strong>{peso(Number(item.balance))} →</strong></span></button>)}</div><Pagination page={clampPage(page, items.length)} total={items.length} onChange={setPage} itemLabel="balances" /></> : !error && <p>No eligible balances currently available. Events with pending cancellations are excluded.</p>}
    </div><ConfirmDialog open={confirmOpen} title="Record cash payment?" message={confirmationMessage} confirmLabel="Record cash received" busy={busy} onConfirm={() => void save()} onCancel={closeConfirmation} /></section>;
}
