import { beforeEach, describe, expect, it, vi } from "vitest";
import { getClassAttendanceOverview } from "@/features/attendance/services/attendance-service";

const repo = vi.hoisted(() => ({
  getActiveTerm: vi.fn(),
  findOfferingsForTerm: vi.fn(),
  findAttendanceEnrollmentKeys: vi.fn(),
  findAttendanceInRange: vi.fn(),
}));

vi.mock("@/features/attendance/repositories/attendance-repository", () => repo);

beforeEach(() => {
  vi.resetAllMocks();
  repo.getActiveTerm.mockResolvedValue({ id: "term" });
  repo.findOfferingsForTerm.mockResolvedValue([
    { id: "math", classroomId: "room", classroom: { code: "ป.6/1" }, course: { name: "คณิตศาสตร์" }, timetableSlots: [{ dayOfWeek: "MON" }] },
    { id: "thai", classroomId: "room", classroom: { code: "ป.6/1" }, course: { name: "ภาษาไทย" }, timetableSlots: [{ dayOfWeek: "TUE" }] },
  ]);
  repo.findAttendanceEnrollmentKeys.mockResolvedValue([{ studentId: "student", classroomId: "room" }]);
  repo.findAttendanceInRange.mockResolvedValue([
    { courseOfferingId: "math", studentId: "student", date: new Date("2026-11-16"), status: "LATE" },
    { courseOfferingId: "math", studentId: "transferred", date: new Date("2026-11-16"), status: "PRESENT" },
  ]);
});

describe("class attendance calendar overview", () => {
  it("counts scheduled offerings, ignores stale enrollments, and scopes the batch to the teacher", async () => {
    const result = await getClassAttendanceOverview("2026-11", "2026-11-16", "teacher");
    expect(repo.findOfferingsForTerm).toHaveBeenCalledWith("term", "teacher");
    expect(repo.findAttendanceInRange).toHaveBeenCalledWith(["math", "thai"], new Date("2026-11-01"), new Date("2026-12-01"));
    expect(result.days[15]).toMatchObject({ date: "2026-11-16", total: 1, checked: 1, late: 1, unchecked: 0, state: "complete" });
    expect(result.days[16]).toMatchObject({ date: "2026-11-17", total: 1, checked: 0, unchecked: 1, state: "empty" });
    expect(result.offerings[1].day.state).toBe("no-session");
  });

  it("keeps a previously recorded date visible even when the weekly schedule has changed", async () => {
    repo.findAttendanceInRange.mockResolvedValue([
      { courseOfferingId: "math", studentId: "student", date: new Date("2026-11-15"), status: "PRESENT" },
    ]);
    const result = await getClassAttendanceOverview("2026-11", "2026-11-15", null);
    expect(result.offerings[0].day).toMatchObject({ checked: 1, state: "complete" });
    expect(result.days[14]).toMatchObject({ total: 1, checked: 1, state: "complete" });
  });
});
