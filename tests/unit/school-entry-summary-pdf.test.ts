import { describe, expect, it } from "vitest";
import { createSchoolEntrySummaryPdf } from "@/features/attendance/services/school-entry-summary-pdf";

describe("createSchoolEntrySummaryPdf", () => {
  it("creates a branded Thai attendance report PDF with charts", async () => {
    const data = await createSchoolEntrySummaryPdf({
      report: {
        enrolledStudents: 35,
        totals: { students: 30, checkIns: 32, checkOuts: 25, late: 2 },
        classrooms: [{ classroomId: "room-1", classroomCode: "ป.6/1", gradeLevel: "ประถมศึกษาปีที่ 6", enrolledStudents: 35, students: 30, checkIns: 32, checkOuts: 25, late: 2 }],
        periods: [{ key: "2026-12-07", label: "7 ธ.ค. 2569", students: 30, checkIns: 32, checkOuts: 25, late: 2 }],
        dailyClassrooms: [{ date: new Date("2026-12-07T00:00:00Z"), classroomId: "room-1", classroomCode: "ป.6/1", students: 30, checkIns: 32, checkOuts: 25, late: 2 }],
        lateStudents: [{ studentId: "student-1", studentName: "ด.ช. ทดสอบ ระบบ", classroomCode: "ป.6/1", date: new Date("2026-12-07T00:00:00.000Z"), checkInAt: new Date("2026-12-07T01:10:00.000Z") }],
      },
      from: "2026-12-07", to: "2026-12-13", groupBy: "week", generatedAt: new Date("2026-12-13T02:00:00.000Z"), scope: "ทั้งโรงเรียน",
    });
    expect(Buffer.from(data).subarray(0, 5).toString()).toBe("%PDF-");
    expect(data.byteLength).toBeGreaterThan(4000);
  });
});
