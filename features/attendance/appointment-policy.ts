const arrivals = new Set(["checked_in", "already_in"]);
const departures = new Set(["checked_out", "already_out"]);

export function appointmentWindow(date: string, startTime: string, endTime: string) {
  return {
    start: new Date(`${date}T${startTime}:00+07:00`),
    end: new Date(`${date}T${endTime}:59.999+07:00`),
  };
}

export function appointmentScanTimes(
  appointment: { date: string; startTime: string; endTime: string },
  scans: { capturedAt: Date; result: string }[],
) {
  const { start, end } = appointmentWindow(appointment.date, appointment.startTime, appointment.endTime);
  let checkInAt: Date | null = null;
  let checkOutAt: Date | null = null;
  for (const { capturedAt, result } of scans) {
    if (capturedAt < start || capturedAt > end) continue;
    if (arrivals.has(result) && (!checkInAt || capturedAt < checkInAt)) checkInAt = capturedAt;
    if (departures.has(result) && (!checkOutAt || capturedAt > checkOutAt)) checkOutAt = capturedAt;
  }
  return { checkInAt, checkOutAt: checkInAt && checkOutAt && checkOutAt < checkInAt ? null : checkOutAt };
}
