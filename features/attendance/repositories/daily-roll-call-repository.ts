import "server-only";

import type { DailyRollCallStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import type { ActionResult } from "@/types/form";
import { lockAbsenceRound, refundConfirmedAbsences } from "@/features/behavior/services/absence-records";

export async function getActiveTerm() {
  return prisma.term.findFirst({
    where: { isActive: true, isDeleted: false },
    select: { id: true, academicYearId: true },
  });
}

export async function findClassrooms(termId: string, academicYearId: string, advisorStaffId?: string | null) {
  return prisma.classroom.findMany({
    where: {
      academicYearId,
      isDeleted: false,
      ...(advisorStaffId ? { advisors: { some: { staffId: advisorStaffId } } } : {}),
    },
    orderBy: { code: "asc" },
    select: { id: true, code: true, gradeLevel: true },
  }).then(async (classrooms) => {
    const activeClassroomIds = await prisma.enrollment.findMany({
      where: { termId, classroomId: { in: classrooms.map((c) => c.id) }, isDeleted: false },
      distinct: ["classroomId"],
      select: { classroomId: true },
    });
    const used = new Set(activeClassroomIds.map((row) => row.classroomId));
    return classrooms.filter((classroom) => used.has(classroom.id));
  });
}

export async function findEnrolledStudents(termId: string, classroomId: string) {
  const enrollments = await prisma.enrollment.findMany({
    where: { termId, classroomId, isDeleted: false, student: { isDeleted: false } },
    orderBy: { student: { studentCode: "asc" } },
    select: {
      student: { select: { id: true, studentCode: true, prefix: true, firstName: true, lastName: true } },
    },
  });
  return enrollments.map((enrollment) => enrollment.student);
}

export async function findRecords(termId: string, date: Date, classroomIds?: string[]) {
  return prisma.dailyAttendance.findMany({
    where: {
      termId,
      date,
      isDeleted: false,
      ...(classroomIds ? { classroomId: { in: classroomIds } } : {}),
    },
    select: { classroomId: true, studentId: true, status: true, autoAbsence: true },
  });
}

export async function findEnrolledRoster(termId: string, classroomIds: string[]) {
  return prisma.enrollment.findMany({
    where: { termId, classroomId: { in: classroomIds }, isDeleted: false, student: { isDeleted: false } },
    select: { classroomId: true, studentId: true },
  });
}

export async function findRecordsInRange(termId: string, start: Date, endExclusive: Date, classroomIds: string[]) {
  return prisma.dailyAttendance.findMany({
    where: { termId, classroomId: { in: classroomIds }, date: { gte: start, lt: endExclusive }, isDeleted: false },
    select: { date: true, classroomId: true, studentId: true, status: true },
  });
}

/** Face scanner and manual gate arrivals used when no homeroom status was saved. */
export async function findGateEntries(termId: string, date: Date) {
  return prisma.schoolEntry.findMany({
    where: { termId, date, checkInAt: { not: null }, isDeleted: false },
    select: { studentId: true, checkInAt: true, method: true, isLate: true },
  });
}

export async function findGateEntriesInRange(termId: string, start: Date, endExclusive: Date) {
  return prisma.schoolEntry.findMany({
    where: { termId, date: { gte: start, lt: endExclusive }, checkInAt: { not: null }, isDeleted: false },
    select: { studentId: true, date: true, isLate: true },
  });
}

export type LineRollCallGuard = { expectedStatus: DailyRollCallStatus | null; eventId: string };

export async function upsertRecords(args: {
  termId: string;
  classroomId: string;
  date: Date;
  recordedById: string | null;
  actorUserId: string;
  entries: { studentId: string; status: DailyRollCallStatus }[];
  line?: LineRollCallGuard;
  expectedStatuses?: ReadonlyMap<string, DailyRollCallStatus | null>;
}): Promise<ActionResult> {
  return prisma.$transaction(async (tx) => {
    await lockAbsenceRound(tx, args.termId, args.date);
    const lineEntry = args.line ? args.entries[0] : undefined;
    if (args.line && (!lineEntry || args.entries.length !== 1)) return { ok: false, message: "กรุณาเลือกนักเรียนทีละคน" };

    const audit = args.line && lineEntry ? {
      actorId: args.actorUserId, action: "attendance.homeroom.line",
      targetType: "student", targetId: lineEntry.studentId, detail: args.line.eventId,
    } : undefined;
    if (audit && await tx.auditLog.findFirst({ where: audit, select: { id: true } })) {
      return { ok: true, message: "บันทึกการเช็กชื่อรายการนี้แล้ว" };
    }

    let entries = args.entries;
    if (args.expectedStatuses) {
      const expected = args.expectedStatuses;
      const where = { termId: args.termId, date: args.date, isDeleted: false, studentId: { in: entries.map((entry) => entry.studentId) } };
      const [saved, gate] = await Promise.all([
        tx.dailyAttendance.findMany({ where, select: { studentId: true, status: true } }),
        tx.schoolEntry.findMany({ where: { ...where, checkInAt: { not: null } }, select: { studentId: true, isLate: true } }),
      ]);
      const current = new Map<string, DailyRollCallStatus>();
      for (const entry of gate) current.set(entry.studentId, entry.isLate ? "LATE" : "PRESENT");
      for (const entry of saved) current.set(entry.studentId, entry.status);
      entries = entries.filter((entry) => current.get(entry.studentId) !== entry.status);
      if (entries.some((entry) => (current.get(entry.studentId) ?? null) !== expected.get(entry.studentId))) {
        return { ok: false, message: "สถานะเปลี่ยนแล้ว กรุณาโหลดรายชื่อใหม่ก่อนบันทึก" };
      }
      if (!entries.length) return { ok: true, message: "บันทึกการเช็กชื่อรายการนี้แล้ว" };
    }

    const protectedStudents = entries.filter((entry) => args.line || args.expectedStatuses ||
      (entry.status !== "SICK_LEAVE" && entry.status !== "PERSONAL_LEAVE"));
    if (protectedStudents.length) {
      const where = {
        termId: args.termId, classroomId: args.classroomId, status: "APPROVED", kind: { not: "LATE" },
        startDate: { lte: args.date }, endDate: { gte: args.date },
        studentId: { in: protectedStudents.map((entry) => entry.studentId) },
      } as const;
      const approved = args.expectedStatuses
        ? await tx.leaveRequest.findMany({ where, select: { studentId: true, kind: true } })
        : await tx.leaveRequest.findFirst({ where, select: { kind: true } });
      const blocked = Array.isArray(approved)
        ? approved.some(({ studentId, kind }) => protectedStudents.find((entry) => entry.studentId === studentId)?.status !==
          (kind === "SICK" ? "SICK_LEAVE" : "PERSONAL_LEAVE"))
        : approved && (!lineEntry || lineEntry.status !== (approved.kind === "SICK" ? "SICK_LEAVE" : "PERSONAL_LEAVE"));
      if (blocked) {
        return { ok: false, message: "มีคำขอลาที่อนุมัติแล้วในวันที่เลือก กรุณาตรวจสอบสถานะก่อนบันทึก" };
      }
    }

    if (args.line && lineEntry) {
      const where = { termId: args.termId, studentId: lineEntry.studentId, date: args.date, isDeleted: false };
      const saved = await tx.dailyAttendance.findFirst({ where, select: { status: true } });
      const gate = saved ? null : await tx.schoolEntry.findFirst({ where: { ...where, checkInAt: { not: null } }, select: { isLate: true } });
      const current = saved?.status ?? (gate ? gate.isLate ? "LATE" : "PRESENT" : null);
      if (current !== args.line.expectedStatus) return { ok: false, message: "สถานะเปลี่ยนแล้ว กรุณาเปิดรายชื่อและตรวจอีกครั้ง" };
    }

    for (const entry of entries) {
      await tx.dailyAttendance.upsert({
        where: { termId_studentId_date: { termId: args.termId, studentId: entry.studentId, date: args.date } },
        update: {
          classroomId: args.classroomId,
          status: entry.status,
          autoAbsence: false,
          recordedById: args.recordedById,
          isDeleted: false,
          deletedAt: null,
        },
        create: {
          termId: args.termId,
          classroomId: args.classroomId,
          studentId: entry.studentId,
          date: args.date,
          status: entry.status,
          recordedById: args.recordedById,
        },
      });
    }
    await refundConfirmedAbsences(tx, args.termId, args.date,
      entries.filter((entry) => entry.status !== "ABSENT").map((entry) => entry.studentId),
      "คืนคะแนนตามสถานะเช็กชื่อที่ครูยืนยัน", args.actorUserId);
    if (audit) await tx.auditLog.create({ data: audit });
    return { ok: true, message: "บันทึกการเช็กชื่อเรียบร้อย" };
  }, { timeout: 20_000 });
}

export async function findRecorderStaffId(userId: string): Promise<string | null> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { staffId: true } });
  return user?.staffId ?? null;
}
