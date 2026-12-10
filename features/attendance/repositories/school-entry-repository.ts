import "server-only";

import prisma from "@/lib/prisma";
import { syncLateBehaviorPoints } from "@/features/behavior/services/late-points";
import { lockAbsenceRound, reconcileGateAbsence } from "@/features/behavior/services/absence-records";

export async function getActiveTerm(): Promise<{ id: string } | null> {
  return prisma.term.findFirst({ where: { isActive: true, isDeleted: false }, select: { id: true } });
}

/**
 * Classrooms in the active academic year, for the entry filter.
 * When `advisorStaffId` is given, only classrooms that teacher advises are
 * returned (teacher sees only their homeroom(s); admin passes null → all).
 */
export async function findClassroomsForActiveYear(advisorStaffId?: string | null) {
  return prisma.classroom.findMany({
    where: {
      isDeleted: false,
      academicYear: { isActive: true, isDeleted: false },
      ...(advisorStaffId ? { advisors: { some: { staffId: advisorStaffId } } } : {}),
    },
    orderBy: { code: "asc" },
    select: { id: true, code: true, gradeLevel: true },
  });
}

/**
 * Students enrolled in the active term (optionally one classroom), by code.
 * When `advisorStaffId` is given, results are restricted to classrooms that
 * teacher advises — so a teacher only ever sees their homeroom students, and a
 * classroomId that isn't theirs yields an empty roster (URL-tamper guard).
 */
export async function findEnrolledStudents(termId: string, classroomId?: string, advisorStaffId?: string | null) {
  const enrollments = await prisma.enrollment.findMany({
    where: {
      termId,
      isDeleted: false,
      student: { isDeleted: false },
      ...(classroomId ? { classroomId } : {}),
      ...(advisorStaffId ? { classroom: { advisors: { some: { staffId: advisorStaffId } } } } : {}),
    },
    orderBy: { student: { studentCode: "asc" } },
    select: {
      classroom: { select: { code: true } },
      student: { select: { id: true, studentCode: true, prefix: true, firstName: true, lastName: true } },
    },
  });
  return enrollments.map((e) => ({ ...e.student, classroomCode: e.classroom.code }));
}

/** Enrollment keys for the already-authorized classroom summaries. */
export function findEntryEnrollmentKeys(termId: string, classroomIds: string[]) {
  return prisma.enrollment.findMany({
    where: { termId, classroomId: { in: classroomIds }, isDeleted: false, student: { isDeleted: false } },
    select: { studentId: true, classroomId: true },
  });
}

/** Gate records for a date, keyed by student. */
export async function findEntries(termId: string, date: Date) {
  return prisma.schoolEntry.findMany({
    where: { termId, date, isDeleted: false },
    select: { id: true, studentId: true, checkInAt: true, checkOutAt: true, isLate: true, method: true, updatedAt: true },
  });
}

export async function findRecentFaceCheckIns(studentId: string, advisorStaffId: string | null) {
  return prisma.schoolEntry.findMany({
    where: {
      studentId,
      checkInAt: { not: null },
      method: "FACE",
      isDeleted: false,
      term: {
        isDeleted: false,
        ...(advisorStaffId ? {
          enrollments: { some: { studentId, isDeleted: false, classroom: { isDeleted: false, advisors: { some: { staffId: advisorStaffId } } } } },
        } : {}),
      },
    },
    orderBy: { date: "desc" },
    take: 5,
    select: { id: true, date: true, checkInAt: true, isLate: true },
  });
}

/** School gate records for a calendar month. */
export async function findEntriesInRange(termId: string, start: Date, endExclusive: Date) {
  return prisma.schoolEntry.findMany({
    where: { termId, date: { gte: start, lt: endExclusive }, isDeleted: false },
    select: { studentId: true, date: true, checkInAt: true, isLate: true },
  });
}

export function findSummaryTerms(start: Date, end: Date) {
  return prisma.term.findMany({
    where: { isDeleted: false, startDate: { lte: end }, endDate: { gte: start }, academicYear: { isDeleted: false } },
    orderBy: [{ startDate: "asc" }, { number: "asc" }],
    select: { id: true, name: true, startDate: true, endDate: true, academicYearId: true, academicYear: { select: { name: true } } },
  });
}

export function findSummaryEnrollments(termIds: string[], advisorStaffId?: string | null) {
  if (!termIds.length) return Promise.resolve([]);
  return prisma.enrollment.findMany({
    where: {
      termId: { in: termIds }, isDeleted: false, student: { isDeleted: false },
      classroom: { isDeleted: false, ...(advisorStaffId ? { advisors: { some: { staffId: advisorStaffId } } } : {}) },
    },
    select: { termId: true, studentId: true, classroomId: true, classroom: { select: { code: true, gradeLevel: true } }, student: { select: { prefix: true, firstName: true, lastName: true } } },
  });
}

export function findSummaryEntries(termIds: string[], start: Date, endExclusive: Date, studentIds: string[]) {
  if (!termIds.length || !studentIds.length) return Promise.resolve([]);
  return prisma.schoolEntry.findMany({
    where: { termId: { in: termIds }, studentId: { in: studentIds }, date: { gte: start, lt: endExclusive }, isDeleted: false },
    select: { termId: true, studentId: true, date: true, checkInAt: true, checkOutAt: true, isLate: true },
    orderBy: { date: "asc" },
  });
}

export function findActiveSummaryPeriods() {
  return prisma.term.findFirst({
    where: { isActive: true, isDeleted: false, academicYear: { isActive: true, isDeleted: false } },
    select: { name: true, startDate: true, endDate: true, academicYear: { select: { name: true, startDate: true, endDate: true } } },
  });
}

export async function getStudentTermRef(studentId: string, termId: string, advisorStaffId?: string | null): Promise<boolean> {
  const enrollment = await prisma.enrollment.findFirst({
    where: { studentId, termId, isDeleted: false,
      ...(advisorStaffId ? { classroom: { advisors: { some: { staffId: advisorStaffId } } } } : {}),
    },
    select: { id: true },
  });
  return enrollment !== null;
}

/** Records a check-in (creates or reactivates the day's gate record). */
export async function upsertCheckIn(termId: string, studentId: string, date: Date, at: Date, isLate: boolean, actorUserId?: string, syncPoints = true): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockAbsenceRound(tx, termId, date);
    await tx.schoolEntry.upsert({
      where: { studentId_date: { studentId, date } },
      update: { checkInAt: at, isLate, method: "MANUAL", isDeleted: false, deletedAt: null },
      create: { termId, studentId, date, checkInAt: at, isLate, method: "MANUAL" },
    });
    if (syncPoints) await syncLateBehaviorPoints(tx, termId, studentId, date, isLate, actorUserId);
    else await reconcileGateAbsence(tx, termId, studentId, date, actorUserId);
  });
}

/** Records a check-out on an existing (or implicitly created) gate record. */
export async function upsertCheckOut(termId: string, studentId: string, date: Date, at: Date): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockAbsenceRound(tx, termId, date);
    const entry = await tx.schoolEntry.upsert({
      where: { studentId_date: { studentId, date } },
      update: { checkOutAt: at, isDeleted: false, deletedAt: null },
      create: { termId, studentId, date, checkInAt: at, checkOutAt: at, method: "MANUAL" },
      select: { checkInAt: true },
    });
    if (entry.checkInAt) await reconcileGateAbsence(tx, termId, studentId, date);
  });
}

export async function correctEntry(input: {
  termId: string; studentId: string; date: Date; advisorStaffId: string | null; actorId: string;
  revision: string; checkInAt: Date; checkOutAt: Date | null; isLate: boolean; reason: string;
}) {
  const { termId, studentId, date } = input;
  return prisma.$transaction(async tx => {
    await lockAbsenceRound(tx, termId, date);
    const enrollment = await tx.enrollment.findFirst({
      where: {
        termId, studentId, isDeleted: false, student: { isDeleted: false },
        term: { isActive: true, isDeleted: false, startDate: { lte: date }, endDate: { gte: date } },
        classroom: { isDeleted: false, ...(input.advisorStaffId ? { advisors: { some: { staffId: input.advisorStaffId } } } : {}) },
      },
      select: { id: true },
    });
    if (!enrollment) return { ok: false, message: "นักเรียนไม่อยู่ในห้องที่คุณดูแล หรือวันที่อยู่นอกภาคเรียนปัจจุบัน" };
    const where = { studentId_date: { studentId, date } };
    const before = await tx.schoolEntry.findUnique({ where });
    if (before?.isDeleted || (before && before.termId !== termId) || (before?.updatedAt.toISOString() ?? "") !== input.revision) {
      return { ok: false, message: "บันทึกมีการเปลี่ยนแปลง กรุณาอัปเดตผลสแกนแล้วลองอีกครั้ง" };
    }
    const sameMinute = (previous: Date | null | undefined, next: Date | null) =>
      previous && next && Math.floor(previous.getTime() / 60000) === Math.floor(next.getTime() / 60000);
    const checkInAt = sameMinute(before?.checkInAt, input.checkInAt) ? before!.checkInAt! : input.checkInAt;
    const checkOutAt = sameMinute(before?.checkOutAt, input.checkOutAt) ? before!.checkOutAt : input.checkOutAt;
    if (checkOutAt && checkOutAt < checkInAt) return { ok: false, message: "เวลาออกต้องไม่อยู่ก่อนเวลาเข้า" };
    if (before?.checkInAt?.getTime() === checkInAt.getTime() && (before?.checkOutAt?.getTime() ?? null) === (checkOutAt?.getTime() ?? null)) {
      return { ok: false, message: "เวลาเข้าและออกยังเหมือนเดิม" };
    }
    const data = {
      checkInAt, checkOutAt, isLate: before?.checkInAt?.getTime() === checkInAt.getTime() ? before.isLate : input.isLate,
      method: before?.checkInAt?.getTime() === checkInAt.getTime() ? before.method : "MANUAL" as const,
    };
    let entryId: string;
    if (before) {
      const changed = await tx.schoolEntry.updateMany({ where: { id: before.id, updatedAt: before.updatedAt, isDeleted: false }, data });
      if (!changed.count) return { ok: false, message: "บันทึกมีการเปลี่ยนแปลง กรุณาอัปเดตผลสแกนแล้วลองอีกครั้ง" };
      entryId = before.id;
    } else {
      entryId = (await tx.schoolEntry.create({ data: { ...data, studentId, termId, date }, select: { id: true } })).id;
    }
    if (before?.checkInAt?.getTime() !== checkInAt.getTime()) {
      await syncLateBehaviorPoints(tx, termId, studentId, date, input.isLate, input.actorId);
    } else {
      await reconcileGateAbsence(tx, termId, studentId, date, input.actorId);
    }
    await tx.auditLog.create({ data: {
      actorId: input.actorId, action: "attendance.gate.correct", targetType: "school-entry", targetId: entryId,
      detail: JSON.stringify({ reason: input.reason, before: { in: before?.checkInAt ?? null, out: before?.checkOutAt ?? null },
        after: { in: checkInAt, out: checkOutAt } }),
    } });
    return { ok: true, message: "บันทึกการแก้เวลาแล้ว" };
  });
}

export async function findEntryCorrections(entryIds: string[]) {
  if (!entryIds.length) return [];
  const logs = await prisma.auditLog.findMany({
    where: { targetType: "school-entry", targetId: { in: entryIds }, action: "attendance.gate.correct" },
    select: { id: true, targetId: true, actorId: true, createdAt: true, detail: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  const actorIds = [...new Set(logs.flatMap(log => log.actorId ? [log.actorId] : []))];
  const actors = actorIds.length ? await prisma.user.findMany({
    where: { id: { in: actorIds } },
    select: { id: true, email: true, staff: { select: { firstName: true, lastName: true } } },
  }) : [];
  const actorById = new Map(actors.map(actor => [actor.id, actor.staff
    ? `${actor.staff.firstName} ${actor.staff.lastName}` : actor.email]));
  return logs.map(log => ({ ...log, actorName: actorById.get(log.actorId ?? "") ?? "บัญชีเดิม" }));
}
