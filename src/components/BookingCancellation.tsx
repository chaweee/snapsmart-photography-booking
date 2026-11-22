import { useEffect, useRef, useState, type FormEvent } from "react";
import { useAuth } from "../auth/authContext";
import { supabase } from "../lib/supabase";
import { estimateRefund } from "../lib/refundEstimate";
import ConfirmDialog from "./ConfirmDialog";
import "./BookingCancellation.css";

type Cancellation = { status: string; reason: string; requested_at: string; verified_amount: number; fee: number; refund_amount: number; qr_path: string; refund_proof_path: string | null; refund_reference: string | null };
const money = (value: number) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(value);

function RefundFilePreview({ url, title, onClose }: { url: string; title: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return <dialog ref={dialog} className="refund-file-dialog" aria-labelledby="refund-file-title" onClose={onClose}><div className="refund-file-header"><div><span>PRIVATE FILE</span><h3 id="refund-file-title">{title}</h3></div><button type="button" aria-label="Close preview" onClick={() => dialog.current?.close()}>×</button></div><div className="refund-file-preview"><img src={url} alt={title} /></div><div className="refund-file-footer">{title === "Client refund QR" && <p>Verify the recipient in your payment app before sending money.</p>}<button type="button" onClick={() => dialog.current?.close()}>Close</button></div></dialog>;
}

export default function BookingCancellation({ bookingId, status, isClient, isTest, requiredDownPayment, refreshBooking }: { bookingId: string; status: string; isClient: boolean; isTest: boolean; requiredDownPayment: number; refreshBooking: () => void }) {
  const { session } = useAuth();
  const [record, setRecord] = useState<Cancellation | null>(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [requestOpen, setRequestOpen] = useState(false);
  const [estimate, setEstimate] = useState<{ verified: number; fee: number; refund: number; verifiedAt: string } | null>(null);
  const [estimateLoading, setEstimateLoading] = useState(false);
  const requestDialog = useRef<HTMLDialogElement>(null);
  const requestAttempt = useRef<{ reason: string; path: string; userId: string } | null>(null);
  const refundAttempt = useRef<{ reference: string; path: string; userId: string } | null>(null);
  const [requestLocked, setRequestLocked] = useState(false);
  const [refundLocked, setRefundLocked] = useState(false);
  const [filePreview, setFilePreview] = useState<{ url: string; title: string } | null>(null);
  const [openingFile, setOpeningFile] = useState(false);
  const [completionFlowReady, setCompletionFlowReady] = useState(false);
  const [reviewChoice, setReviewChoice] = useState<"approve" | "decline" | null>(null);
  const [refundConfirmOpen, setRefundConfirmOpen] = useState(false);
  const refundForm = useRef<FormData | null>(null);
  useEffect(() => {
    if (requestOpen && requestDialog.current && !requestDialog.current.open) requestDialog.current.showModal();
    if (!requestOpen && requestDialog.current?.open) requestDialog.current.close();
  }, [requestOpen]);
  useEffect(() => {
    if (isClient) return;
    let active = true;
    void supabase.rpc("refund_completion_flow_version").then(({ data, error: failure }) => { if (active) setCompletionFlowReady(!failure && data === 2); });
    return () => { active = false; };
  }, [isClient]);
  useEffect(() => {
    let active = true;
    void supabase.from("booking_cancellations").select("status,reason,requested_at,verified_amount,fee,refund_amount,qr_path,refund_proof_path,refund_reference").eq("booking_id", bookingId).maybeSingle().then(({ data, error: failure }) => {
      if (!active) return;
      if (failure) setError("Cancellation details are unavailable. Please contact the studio.");
      else { setRecord(data); setError(""); }
      setLoading(false);
    });
    return () => { active = false; };
  }, [bookingId, revision]);

  async function upload(file: File) {
    if (!session || !file.size || file.size > 5 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Choose a JPEG, PNG, or WebP image up to 5 MB.");
    const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = `${session.user.id}/${crypto.randomUUID()}.${extension}`;
    const { error: failure } = await supabase.storage.from("refund-files").upload(path, file, { contentType: file.type });
    if (failure) throw new Error(failure.message);
    return path;
  }
  async function viewFile(path: string, title: string) {
    if (openingFile) return;
    setOpeningFile(true); setError("");
    try {
      const { data, error: failure } = await supabase.storage.from("refund-files").download(path);
      if (failure || !data) throw new Error("Could not open the file. Please try again.");
      setFilePreview({ url: URL.createObjectURL(data), title });
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not open the file."); }
    finally { setOpeningFile(false); }
  }
  async function requestCancellation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const form = new FormData(event.currentTarget); const file = form.get("qr");
    setBusy(true); setError("");
    try {
      if (!requestAttempt.current) {
        if (!(file instanceof File) || !session) throw new Error("Choose your refund QR image.");
        const reason = String(form.get("reason") ?? "").trim();
        const path = await upload(file);
        requestAttempt.current = { reason, path, userId: session.user.id }; setRequestLocked(true);
      }
      const attempt = requestAttempt.current;
      if (!session || session.user.id !== attempt.userId) throw new Error("Your account changed. Please sign in again and check the booking before retrying.");
      const { error: failure } = await supabase.rpc("request_booking_cancellation", { p_booking_id: bookingId, p_reason: attempt.reason, p_qr_path: attempt.path });
      if (failure) throw new Error(failure.message);
      setRequestOpen(false); setRevision((value) => value + 1);
    } catch (failure) { setError(`${failure instanceof Error ? failure.message : "Request failed."} Check the booking before retrying; the same uploaded QR will be reused.`); }
    finally { setBusy(false); }
  }
  async function openRequest() {
    setError(""); setEstimate(null); setEstimateLoading(true); setRequestOpen(true);
    try {
      const { data, error: failure } = await supabase.from("payments").select("id,amount,verified_at").eq("booking_id", bookingId).eq("status", "Verified").order("verified_at", { ascending: true }).order("id", { ascending: true });
      if (failure) throw new Error(failure.message);
      const result = estimateRefund(data ?? [], requiredDownPayment, Date.now());
      if (!result) throw new Error("The verified payment timing could not be determined. Please contact the studio.");
      setEstimate(result);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not estimate the refund."); }
    finally { setEstimateLoading(false); }
  }
  async function review(approve: boolean) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const { error: failure } = await supabase.rpc("review_booking_cancellation", { p_booking_id: bookingId, p_approve: approve });
      if (failure) throw new Error(failure.message);
      setRevision((value) => value + 1); refreshBooking();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Review failed."); }
    finally { setBusy(false); setReviewChoice(null); }
  }
  function recordRefund(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy || !record) return;
    const form = new FormData(event.currentTarget);
    const proof = form.get("proof");
    if (!refundAttempt.current && Number(record.refund_amount) > 0 && !String(form.get("reference") ?? "").trim() && (!(proof instanceof File) || !proof.size)) { setError("Enter a transfer reference or upload refund proof."); return; }
    setError(""); refundForm.current = form; setRefundConfirmOpen(true);
  }
  async function confirmRefund() {
    const form = refundForm.current;
    if (busy || !record || !form) return;
    setBusy(true); setError("");
    try {
      if (!refundAttempt.current) {
        if (!session) throw new Error("Please sign in again.");
        const file = form.get("proof");
        const path = file instanceof File && file.size > 0 ? await upload(file) : "";
        refundAttempt.current = { reference: String(form.get("reference") ?? "").trim(), path, userId: session.user.id }; setRefundLocked(true);
      }
      const attempt = refundAttempt.current;
      if (!session || session.user.id !== attempt.userId) throw new Error("Your account changed. Check the refund status before retrying.");
      const { error: failure } = await supabase.rpc("record_cancellation_refund", { p_booking_id: bookingId, p_reference: attempt.reference, p_proof_path: attempt.path });
      if (failure) throw new Error(failure.message);
      setRevision((value) => value + 1); refreshBooking();
    } catch (failure) { setError(`${failure instanceof Error ? failure.message : "Could not record refund."} Check the refund status before retrying; do not send money twice.`); }
    finally { setBusy(false); setRefundConfirmOpen(false); }
  }

  if (isTest) return null;
  return <section className={`booking-cancellation${!isClient ? " is-admin" : ""}${isClient && !record && !loading && status === "Confirmed" ? " is-compact" : ""}`}><h4>Cancellation &amp; refund</h4>{loading ? <p>Loading cancellation details…</p> : <>
    {record ? <><div className="cancellation-record-heading"><span className={`cancellation-status is-${isClient && record.status === "approved" ? "requested" : record.status}`}>{isClient && record.status === "approved" ? "Processing" : record.status.replaceAll("_", " ")}</span><small>Requested {new Date(record.requested_at).toLocaleString("en-PH")}</small></div><div className="cancellation-reason"><span>REASON FOR CANCELLATION</span><p>{record.reason}</p></div><div className="cancellation-amounts"><div><span>Verified payments</span><strong>{money(Number(record.verified_amount))}</strong></div><div><span>Cancellation fee</span><strong>{money(Number(record.fee))}</strong></div><div><span>Refund amount</span><strong>{money(Number(record.refund_amount))}</strong></div></div><div className="booking-cancellation-actions">{!isClient && <button type="button" disabled={openingFile} onClick={() => void viewFile(record.qr_path, "Client refund QR")}>{openingFile ? "Loading…" : "View client refund QR"}</button>}{record.refund_proof_path && <button type="button" disabled={openingFile} onClick={() => void viewFile(record.refund_proof_path!, "Refund proof")}>View refund proof</button>}</div>{record.refund_reference && <p>Transfer reference: {record.refund_reference}</p>}{isClient && record.status === "approved" && <p>Your request is being processed. The studio will notify you after recording the refund.</p>}{record.status === "refund_sent" && <p>The studio marked this transfer as sent. Please check the receiving account; the screenshot does not confirm receipt.</p>}
      {!isClient && !completionFlowReady && (record.status === "requested" || record.status === "approved") && <p role="alert">The updated refund workflow is not available on the database yet. Do not process this request until setup is complete.</p>}
      {!isClient && record.status === "requested" && <><p>Review the signed agreement and payment records before deciding. Older agreements may have different terms.</p><div className="booking-cancellation-actions"><button disabled={busy || !completionFlowReady} type="button" onClick={() => setReviewChoice("decline")}>Decline request</button><button disabled={busy || !completionFlowReady} type="button" onClick={() => setReviewChoice("approve")}>Approve cancellation</button></div></>}
      {!isClient && record.status === "approved" && <form className="refund-record-form" onSubmit={recordRefund}><div className="refund-record-header"><div><span>REFUND PROCESSING</span><h4>Record manual refund</h4><p>Send the refund using the client's QR. Then enter a transfer reference, upload proof, or provide both. This form does not transfer money.</p></div><div className="refund-record-amount"><span>AMOUNT TO SEND</span><strong>{money(Number(record.refund_amount))}</strong></div></div>{Number(record.refund_amount) > 0 && <fieldset className="refund-record-fields" disabled={refundLocked || busy || !completionFlowReady}><label>Transfer reference<input name="reference" maxLength={150} placeholder="e.g. GCash reference number" /><small>Provide this or upload proof.</small></label><label>Refund proof<input name="proof" type="file" accept="image/jpeg,image/png,image/webp" /><small>Optional if a reference is provided · JPEG, PNG or WebP · Up to 5 MB</small></label></fieldset>}<div className="refund-record-footer"><p>Double-check the recipient and amount before confirming.</p><button type="submit" disabled={busy || !completionFlowReady}>{refundLocked ? "Retry recording" : Number(record.refund_amount) > 0 ? "Record refund sent →" : "Record no refund due"}</button></div></form>}
    </> : isClient && status === "Confirmed" ? <button type="button" className="booking-cancellation-trigger" onClick={() => void openRequest()}>Request Cancellation</button> : <p>{isClient ? "For cancellation questions, contact the studio." : "No cancellation request."}</p>}
    {error && !requestOpen && <p role="alert">{error}</p>}</>}
    {filePreview && <RefundFilePreview url={filePreview.url} title={filePreview.title} onClose={() => setFilePreview(null)} />}
    <ConfirmDialog open={reviewChoice !== null} title={reviewChoice === "approve" ? "Approve cancellation?" : "Decline cancellation?"} message={reviewChoice === "approve" ? "Next, send the refund manually and upload your transfer proof. The booking is cancelled when the refund is recorded; approval alone does not transfer money." : "The request will be declined and the booking will remain unchanged."} confirmLabel={reviewChoice === "approve" ? "Approve cancellation" : "Decline request"} busy={busy} onConfirm={() => void review(reviewChoice === "approve")} onCancel={() => setReviewChoice(null)} />
    <ConfirmDialog open={refundConfirmOpen} title="Record refund?" message="Confirm that the refund was sent manually and the details are correct. This action does not transfer money; check the transaction before retrying." confirmLabel="Confirm record" busy={busy} onConfirm={() => void confirmRefund()} onCancel={() => setRefundConfirmOpen(false)} />
    <dialog ref={requestDialog} className="cancellation-request-dialog" aria-labelledby="cancellation-request-title" onCancel={(event) => { event.preventDefault(); if (!busy) setRequestOpen(false); }}>
      <form onSubmit={requestCancellation}><header className="cancellation-modal-header"><div><span>BOOKING REQUEST</span><h3 id="cancellation-request-title">Request cancellation</h3><p>Your request will be reviewed by the studio before your booking is cancelled.</p></div><button type="button" className="cancellation-modal-close" aria-label="Close" disabled={busy} onClick={() => setRequestOpen(false)}>×</button></header>
        <div className="cancellation-modal-estimate" aria-live="polite"><strong>Estimated refund</strong>{estimateLoading ? <p>Checking verified payments…</p> : estimate ? <><p>Down payment completed: {new Date(estimate.verifiedAt).toLocaleString("en-PH")}</p><p>Verified payments: {money(estimate.verified)}</p><p>Estimated cancellation fee: <strong>{money(estimate.fee)}</strong>{estimate.fee > 0 ? " (more than 72 hours)" : " (within 72 hours)"}</p><p>Estimated refund: <strong>{money(estimate.refund)}</strong></p><small>The final amount is calculated by the server when you submit. The fee may change if the 72-hour window ends before submission.</small></> : <p>Unable to estimate. Please contact the studio.</p>}</div>
        <fieldset disabled={requestLocked || busy}><label className="cancellation-modal-field">Reason for cancellation<textarea name="reason" required maxLength={2000} placeholder="Let us know why you need to cancel" /></label>
        <label className="cancellation-modal-field">Your refund QR<input name="qr" type="file" accept="image/jpeg,image/png,image/webp" required /><small>JPEG, PNG or WebP · Up to 5 MB. Make sure the QR belongs to your receiving account.</small></label></fieldset>
        {error && <p className="cancellation-modal-error" role="alert">{error}</p>}
        <div className="cancellation-modal-actions"><button type="button" disabled={busy} onClick={() => setRequestOpen(false)}>Go back</button><button type="submit" disabled={busy}>{busy ? "Submitting…" : requestLocked ? "Retry request" : "Submit request"}</button></div>
      </form>
    </dialog></section>;
}
