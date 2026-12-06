import { describe, expect, it } from "vitest";
import { appointmentScanTimes } from "@/features/attendance/appointment-policy";
import { isNonInstructionDay } from "@/features/behavior/absence-policy";

const date = "2026-12-06";
const window = { date, startTime: "09:00", endTime: "11:00" };
const scan = (time: string, result: string) => ({
  capturedAt: new Date(`${date}T${time}+07:00`),
  result,
});

describe("student appointments", () => {
  it("uses only successful scans during the appointment and counts repeated entries once", () => {
    const first = scan("09:10:00", "already_in");
    const last = scan("10:55:00", "already_out");
    expect(appointmentScanTimes(window, [
      scan("08:00:00", "checked_in"), scan("09:05:00", "rejected"),
      last, scan("09:30:00", "already_in"), first, scan("11:03:00", "already_out"),
    ])).toEqual({ checkInAt: first.capturedAt, checkOutAt: last.capturedAt });
  });

  it("keeps checkout evidence without inventing an arrival", () => {
    const exit = scan("11:00:59", "checked_out");
    expect(appointmentScanTimes(window, [exit])).toEqual({ checkInAt: null, checkOutAt: exit.capturedAt });
  });

  it("treats weekends and configured school holidays as non-instruction days", () => {
    expect(isNonInstructionDay(new Date("2026-12-06"), [])).toBe(true);
    expect(isNonInstructionDay(new Date("2026-12-07"), ["2026-12-07"])).toBe(true);
    expect(isNonInstructionDay(new Date("2026-12-07"), [])).toBe(false);
  });
});
