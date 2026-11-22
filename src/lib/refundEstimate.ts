type VerifiedPayment = { id: string; amount: number | string; verified_at: string | null };

/** Client-side preview only; the server is authoritative at submission time. */
export function estimateRefund(payments: VerifiedPayment[], requiredDownPayment: number, now: number) {
  const required = Math.round(requiredDownPayment * 100);
  if (!Number.isFinite(now) || !Number.isSafeInteger(required) || required <= 0) return null;
  let total = 0;
  const timed: { id: string; amount: number; timestamp: number; verifiedAt: string }[] = [];
  for (const payment of payments) {
    const amount = Math.round(Number(payment.amount) * 100);
    if (!Number.isSafeInteger(amount) || amount <= 0) return null;
    total += amount;
    if (!Number.isSafeInteger(total)) return null;
    if (payment.verified_at) {
      const timestamp = Date.parse(payment.verified_at);
      if (!Number.isFinite(timestamp)) return null;
      timed.push({ id: payment.id, amount, timestamp, verifiedAt: payment.verified_at });
    }
  }
  timed.sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id));
  let running = 0;
  const completed = timed.find((payment) => { running += payment.amount; return running >= required; });
  if (!completed) return null;
  const fee = now > completed.timestamp + 72 * 60 * 60 * 1000 ? Math.min(100000, total) : 0;
  return { verified: total / 100, fee: fee / 100, refund: (total - fee) / 100, verifiedAt: completed.verifiedAt };
}
