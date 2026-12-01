import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { clearPasswordRecovery, hasPasswordRecovery, supabase } from "../lib/supabase";
import { isValidEmail } from "../lib/validation";
import "./RegistrationConfirmed.css";
import "./PasswordRecovery.css";

type Status = "checking" | "ready" | "invalid" | "done";

export default function PasswordRecovery({ mode }: { mode: "request" | "reset" }) {
  const [status, setStatus] = useState<Status>(mode === "request" ? "ready" : "checking");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (mode !== "reset") return;
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (active && event === "PASSWORD_RECOVERY" && session?.user && hasPasswordRecovery(session.user.id)) setStatus("ready");
    });
    void supabase.auth.getSession().then(({ data }) => {
      if (active) setStatus(data.session?.user && hasPasswordRecovery(data.session.user.id) ? "ready" : "invalid");
    }).catch(() => { if (active) setStatus("invalid"); });
    return () => { active = false; subscription.unsubscribe(); };
  }, [mode]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (mode === "request" && !isValidEmail(email.trim())) { setError("Please enter a valid email address."); return; }
    if (mode === "reset") {
      if (password.length < 8 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9\s]/.test(password)) { setError("Use at least 8 characters, including uppercase, lowercase, a number, and a special character."); return; }
      if (password !== confirm) { setError("Passwords do not match."); return; }
    }
    setBusy(true);
    try {
      if (mode === "request") {
        const { error: requestError } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/auth/reset-password` });
        if (requestError) throw requestError;
      } else {
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (sessionError || !data.session?.user || !hasPasswordRecovery(data.session.user.id)) throw new Error("This recovery link is invalid or expired. Please request a new one.");
        const { error: updateError } = await supabase.auth.updateUser({ password });
        if (updateError) throw updateError;
        clearPasswordRecovery();
        setPassword(""); setConfirm("");
      }
      setStatus("done");
    } catch (failure) {
      setError(mode === "request" ? "We couldn't send the request. Please try again later." : failure instanceof Error ? failure.message : "Could not update your password. Please try again.");
    } finally { setBusy(false); }
  }

  return <main className="confirmation-page"><section className="confirmation-card recovery-card">
    <Link className="confirmation-brand" to="/">SNAPSMART <span>· TONI PHOTOGRAPHY</span></Link>
    <div className="confirmation-icon" aria-hidden="true">✦</div>
    {status === "checking" ? <><h1>Checking your reset link</h1><p role="status">Please wait…</p></> : status === "invalid" ? <><h1>Reset link unavailable</h1><p>The link may have expired or already been used. Request a new one and open it in the same browser.</p><Link className="confirmation-button" to="/forgot-password">Request a new link →</Link></> : status === "done" ? <><h1>{mode === "request" ? "Check your email" : "Password updated"}</h1><p>{mode === "request" ? "If an account exists for that email, a reset link will be sent. Check your spam folder too." : "Your password has been updated. You can now sign in with your new password."}</p><Link className="confirmation-button" to="/login">Go to log in →</Link></> : <><p className="confirmation-eyebrow">ACCOUNT SECURITY</p><h1>{mode === "request" ? "Reset your password" : "Choose a new password"}</h1><p>{mode === "request" ? "Enter your account email and we'll send you a secure reset link." : "Choose a strong password for your account."}</p><form className="recovery-form" onSubmit={(event) => void submit(event)}>
      {mode === "request" ? <label>Email address<input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label> : <><label>New password<span className="recovery-password-field"><input type={showPassword ? "text" : "password"} autoComplete="new-password" required value={password} onChange={(event) => setPassword(event.target.value)} /><button type="button" aria-label={showPassword ? "Hide new password" : "Show new password"} aria-pressed={showPassword} onClick={() => setShowPassword((value) => !value)}>{showPassword ? "Hide" : "Show"}</button></span></label><label>Confirm new password<span className="recovery-password-field"><input type={showConfirm ? "text" : "password"} autoComplete="new-password" required value={confirm} onChange={(event) => setConfirm(event.target.value)} /><button type="button" aria-label={showConfirm ? "Hide password confirmation" : "Show password confirmation"} aria-pressed={showConfirm} onClick={() => setShowConfirm((value) => !value)}>{showConfirm ? "Hide" : "Show"}</button></span></label><small>At least 8 characters, with uppercase, lowercase, a number, and a special character.</small></>}
      {error && <p className="recovery-error" role="alert">{error}</p>}<button className="confirmation-button" type="submit" disabled={busy}>{busy ? "Please wait…" : mode === "request" ? "Send reset link" : "Update password"}</button>
    </form><Link className="recovery-back" to="/login">← Back to log in</Link></>}
  </section></main>;
}
