import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { CurrentUser } from "@/lib/dal";
import prisma from "@/lib/prisma";
import { getLineDisplayNames } from "@/features/line/services/line-profiles";
import { validReportDate, type LeaveDailyReport } from "@/features/leave/daily-report";
import { behaviorScore } from "@/features/behavior/behavior-score";
import { getBehaviorScores } from "@/features/behavior/services/behavior-scores";

async function getReportTerm() {
  return prisma.term.findFirst({ where: { isActive: true, isDeleted: false, academicYear: { isActive: true, isDeleted: false } },
    select: { id: true, name: true, academicYearId: true } });
}

function enrollmentScope(term: { id: string; academicYearId: string }): Prisma.EnrollmentWhereInput {
  return { termId: term.id, isDeleted: false, student: { isDeleted: false },
    classroom: { isDeleted: false, academicYearId: term.academicYearId } };
}

function requestClassroomScope(user: Pick<CurrentUser, "role" | "staffId">): Prisma.ClassroomWhereInput {
  if (user.role !== "ADMIN" && user.role !== "TEACHER") throw new Error("Forbidden");
  return { isDeleted: false, ...(user.role === "ADMIN" ? {} : { advisors: { some: { staffId: user.staffId ?? "__no_staff__" } } }) };
}

export async function getNewLeaveRequestCounts(user: CurrentUser, since: Date, checkedAt: Date) {
  const classroom = requestClassroomScope(user);
  const term = await getReportTerm();
  const counts = { SICK: 0, PERSONAL: 0, LATE: 0 };
  if (!term) return counts;
  const groups = await prisma.leaveRequest.groupBy({ by: ["kind"], _count: { _all: true },
    where: { termId: term.id, isDeleted: false, status: "PENDING", createdAt: { gt: since, lte: checkedAt },
      classroom, student: { enrollments: { some: enrollmentScope(term) } } },
  });
  for (const group of groups) counts[group.kind] = group._count._all;
  return counts;
}

export async function getLeaveDailyReport(user: CurrentUser, date: string, allDates = false): Promise<LeaveDailyReport> {
  const classroom = requestClassroomScope(user);
  if (!validReportDate(date)) throw new Error("Invalid report date");
  const term = await getReportTerm();
  if (!term) return { date, term: null, totalStudents: 0, teacherScoped: user.role !== "ADMIN", allDates, items: [] };
  // The denominator is all currently enrolled students, even for advisor-scoped views.
  const enrollments = await prisma.enrollment.findMany({ where: enrollmentScope(term), select: { studentId: true } });
  const ids = [...new Set(enrollments.map(enrollment => enrollment.studentId))];
  const day = new Date(`${date}T00:00:00Z`);
  const rows = await prisma.leaveRequest.findMany({
    where: { termId: term.id, isDeleted: false, studentId: { in: ids }, ...(allDates ? {} : { startDate: { lte: day }, endDate: { gte: day } }), classroom },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    select: { id: true, studentId: true, parentLineUserId: true, submittedBy: { select: { staff: { select: { firstName: true, lastName: true } } } }, kind: true, expectedArrivalTime: true, startDate: true, endDate: true, reason: true, status: true, reviewNote: true, advisorNotifiedCount: true, advisorLineTargets: true, createdAt: true,
      student: { select: { studentCode: true, firstName: true, lastName: true, guardians: { where: { isDeleted: false }, select: { fullName: true, relation: true, lineUserId: true } } } }, classroom: { select: { code: true } } },
  });
  const [names, scores] = await Promise.all([
    getLineDisplayNames(rows.flatMap(row => row.parentLineUserId ? [row.parentLineUserId] : []), { lookupBudgetMs: 6000 }),
    getBehaviorScores(term.id, rows.map(row => row.studentId)),
  ]);
  return { date, term: term.name, totalStudents: ids.length, teacherScoped: user.role !== "ADMIN", allDates, items: rows.map(row => ({
    id: row.id, studentId: row.studentId, studentCode: row.student.studentCode, studentName: `${row.student.firstName} ${row.student.lastName}`, classroomCode: row.classroom.code,
    behaviorScore: scores.get(row.studentId) ?? behaviorScore(),
    kind: row.kind, expectedArrivalTime: row.expectedArrivalTime, startDate: row.startDate.toISOString().slice(0, 10), endDate: row.endDate.toISOString().slice(0, 10), reason: row.reason, status: row.status, reviewNote: row.reviewNote,
    advisorNotifiedCount: row.advisorNotifiedCount, advisorTargetCount: row.advisorLineTargets.length, createdAt: row.createdAt.toISOString(),
    submittedBySchool: row.parentLineUserId === null,
    sender: row.parentLineUserId ? { displayName: names.get(row.parentLineUserId) ?? null,
      guardianNames: row.student.guardians.filter(guardian => guardian.lineUserId === row.parentLineUserId).map(guardian => `${guardian.fullName}${guardian.relation ? ` (${guardian.relation})` : ""}`),
      reference: createHash("sha256").update(row.parentLineUserId).digest("hex").slice(0, 12).toUpperCase() } : { displayName: row.submittedBy?.staff ? `${row.submittedBy.staff.firstName} ${row.submittedBy.staff.lastName}` : "เจ้าหน้าที่โรงเรียน", guardianNames: [], reference: "" },
  })) };
}
