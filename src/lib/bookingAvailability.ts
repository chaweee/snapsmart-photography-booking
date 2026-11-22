import { supabase } from "./supabase";

export async function assertDateAvailable(date: string) {
  const next = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(next.getTime())) throw new Error("Choose a valid event date.");
  next.setUTCDate(next.getUTCDate() + 1);
  const { data, error } = await supabase.rpc("unavailable_booking_dates", { p_start: date, p_end: next.toISOString().slice(0, 10) });
  if (error) throw new Error("Could not check date availability. Please try again before sending payment proof.");
  if ((data ?? []).length) throw new Error("This event date is no longer available. Please choose another date.");
}
