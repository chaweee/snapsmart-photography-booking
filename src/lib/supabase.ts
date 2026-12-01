import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!url || !key) throw new Error("Missing Supabase configuration. Check .env.local.");

export const supabase = createClient(url, key);

// Registered immediately so a recovery event is not missed before the page mounts.
const recoveryKey = "snapsmart-password-recovery";
export function clearPasswordRecovery() {
  try { sessionStorage.removeItem(recoveryKey); } catch { /* storage unavailable */ }
}
export function hasPasswordRecovery(userId: string) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(recoveryKey) || "null") as { userId?: string; at?: number } | null;
    return saved?.userId === userId && typeof saved.at === "number" && Date.now() - saved.at < 15 * 60 * 1000;
  } catch { return false; }
}
supabase.auth.onAuthStateChange((event, session) => {
  if (event === "PASSWORD_RECOVERY" && session?.user.id) {
    try { sessionStorage.setItem(recoveryKey, JSON.stringify({ userId: session.user.id, at: Date.now() })); } catch { /* storage unavailable */ }
  } else if (event === "SIGNED_OUT") clearPasswordRecovery();
});
