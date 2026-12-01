export type PeriodKind = "all" | "day" | "week" | "month" | "year";

export function periodRange(kind: PeriodKind, date: string) {
  if (kind === "all" || !date) return { start: "", end: "", label: "All event dates", key: kind === "all" ? "all" : "invalid" };
  const [year, month, day] = date.split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 1, day));
  if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== date || year < 2000 || year > 9998) return { start: "", end: "", label: "Choose a valid date", key: "invalid" };
  if (kind === "week") start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  if (kind === "month" || kind === "year") start.setUTCDate(1);
  if (kind === "year") start.setUTCMonth(0);
  const end = new Date(start);
  if (kind === "day") end.setUTCDate(end.getUTCDate() + 1);
  if (kind === "week") end.setUTCDate(end.getUTCDate() + 7);
  if (kind === "month") end.setUTCMonth(end.getUTCMonth() + 1);
  if (kind === "year") end.setUTCFullYear(end.getUTCFullYear() + 1);
  const startText = start.toISOString().slice(0, 10);
  const endText = end.toISOString().slice(0, 10);
  const last = new Date(end); last.setUTCDate(last.getUTCDate() - 1);
  const label = kind === "day" ? startText : `${startText} to ${last.toISOString().slice(0, 10)}`;
  return { start: startText, end: endText, label, key: `${kind}:${startText}:${endText}` };
}
