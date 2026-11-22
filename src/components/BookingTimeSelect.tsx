const times = Array.from({ length: 24 * 12 }, (_, index) => {
  const hour = Math.floor(index / 12);
  const minute = (index % 12) * 5;
  const value = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  const label = `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
  return { value, label };
});

export default function BookingTimeSelect({ describedBy }: { describedBy?: string }) {
  return <select name="startTime" defaultValue="" aria-describedby={describedBy} required>
    <option value="" disabled>Choose a start time</option>
    {times.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
  </select>;
}
