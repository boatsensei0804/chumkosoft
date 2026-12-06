import "server-only";

import type { Prisma } from "@prisma/client";
import { z } from "zod";
import prisma from "@/lib/prisma";
import type { CurrentUser } from "@/lib/dal";
import type { ActionResult } from "@/types/form";
import { validReportDate } from "@/features/leave/daily-report";
import { appointmentScanTimes, appointmentWindow } from "../appointment-policy";

const clockTime = z.string().regex(/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/);
const appointmentInput = z.object({
  date: z.string().refine(validReportDate),
  title: z.string().trim().min(1).max(120),
  startTime: clockTime,
  endTime: clockTime,
  students: z.array(z.string().min(1).max(120)).max(1500),
}).refine(({ startTime, endTime }) => startTime < endTime);

type StaffScope = Pick<CurrentUser, "role" | "staffId">;

function appointmentVisibility(user: Pick<CurrentUser, "id" | "role">): Prisma.StudentAppointmentWhereInput {
  return user.role === "ADMIN" ? {} : { createdById: user.id };
}

export async function getAppointmentMonth(month: string, user: CurrentUser) {
  const start = new Date(`${month}-01T00:00:00Z`);
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1);
  const days = await prisma.studentAppointment.groupBy({
    by: ["date"],
    where: { date: { gte: start, lt: end }, term: { isDeleted: false }, ...appointmentVisibility(user) },
    _count: { _all: true },
  });
  return new Map(days.map(({ date, _count }) => [date.toISOString().slice(0, 10), _count._all]));
}

function findTerm(db: Prisma.TransactionClient, date: Date) {
  return db.term.findFirst({
    where: { isDeleted: false, startDate: { lte: date }, endDate: { gte: date } },
    orderBy: [{ startDate: "desc" }, { id: "asc" }],
    select: { id: true },
  });
}

function eligibleStudents(termId: string, user: StaffScope): Prisma.EnrollmentWhereInput {
  const base: Prisma.EnrollmentWhereInput = {
    termId, status: "ACTIVE", isDeleted: false, student: { isDeleted: false },
  };
  if (user.role === "ADMIN") return { ...base, classroom: { isDeleted: false } };
  if (user.role !== "TEACHER" || !user.staffId) return { ...base, classroomId: { in: [] } };
  return { ...base, classroom: {
    isDeleted: false,
    OR: [
      { advisors: { some: { staffId: user.staffId } } },
      { offerings: { some: { termId, teacherId: user.staffId, isDeleted: false } } },
    ],
  } };
}

async function getRoster(termId: string, user: StaffScope) {
  const enrollments = await prisma.enrollment.findMany({
    where: eligibleStudents(termId, user),
    orderBy: [{ classroom: { code: "asc" } }, { student: { studentCode: "asc" } }],
    select: {
      student: { select: { id: true, prefix: true, firstName: true, lastName: true, studentCode: true } },
      classroom: { select: { code: true } },
    },
  });
  return enrollments.map(({ student, classroom }) => ({
    id: student.id, code: student.studentCode, classroom: classroom.code,
    name: [student.prefix, student.firstName, student.lastName].filter(Boolean).join(" "),
  }));
}

export async function getAppointmentDay(date: string, user: CurrentUser) {
  const day = new Date(`${date}T00:00:00Z`);
  const term = await findTerm(prisma, day);
  if (!term) return { term: null, roster: [], appointments: [] };
  const [roster, appointments] = await Promise.all([
    getRoster(term.id, user),
    prisma.studentAppointment.findMany({
      where: { termId: term.id, date: day, ...appointmentVisibility(user) },
      orderBy: [{ startTime: "asc" }, { id: "asc" }],
      select: { id: true, title: true, startTime: true, endTime: true, walkIn: true, createdById: true,
        participants: { select: { studentId: true } }, createdBy: { select: { role: true, staffId: true } } },
    }),
  ]);
  if (!appointments.length) return { term, roster, appointments: [] };

  const rosterByCreator = new Map<string, typeof roster>();
  if (user.role === "ADMIN") {
    const walkInCreators = new Map(appointments.filter((appointment) => appointment.walkIn && appointment.createdBy?.role === "TEACHER")
      .map(({ createdById, createdBy }) => [createdById!, createdBy!]));
    await Promise.all([...walkInCreators].map(async ([id, creator]) => rosterByCreator.set(id, await getRoster(term.id, creator))));
  }
  const studentsByAppointment = appointments.map((appointment) => {
    if (!appointment.walkIn) {
      const ids = new Set(appointment.participants.map(({ studentId }) => studentId));
      return roster.filter(({ id }) => ids.has(id));
    }
    if (!appointment.createdById || !appointment.createdBy) return [];
    if (user.role !== "ADMIN" || appointment.createdBy.role === "ADMIN") return roster;
    return rosterByCreator.get(appointment.createdById) ?? [];
  });
  const candidateIds = [...new Set(studentsByAppointment.flatMap((students) => students.map(({ id }) => id)))];
  const { start, end } = appointmentWindow(date, "00:00", "23:59");
  const entries = await prisma.schoolEntry.findMany({
    where: { date: day, termId: term.id, studentId: { in: candidateIds }, isDeleted: false },
    select: { studentId: true, checkInAt: true, checkOutAt: true },
  });
  const scans = await prisma.scannerSyncEvent.findMany({
    where: { studentId: { in: entries.map(({ studentId }) => studentId) }, capturedAt: { gte: start, lte: end },
      result: { in: ["checked_in", "checked_out", "already_in", "already_out"] } },
    select: { studentId: true, capturedAt: true, result: true },
  });
  const scansByStudent = new Map<string, typeof scans>();
  for (const { studentId, checkInAt, checkOutAt } of entries) {
    scansByStudent.set(studentId, [
      ...(checkInAt ? [{ studentId, capturedAt: checkInAt, result: "checked_in" }] : []),
      ...(checkOutAt ? [{ studentId, capturedAt: checkOutAt, result: "checked_out" }] : []),
    ]);
  }
  for (const scan of scans) scansByStudent.get(scan.studentId)?.push(scan);
  return {
    term, roster,
    appointments: appointments.map(({ id, title, startTime, endTime, walkIn }, index) => ({
      id, title, startTime, endTime, walkIn,
      students: studentsByAppointment[index].map((student) => ({
        ...student, ...appointmentScanTimes({ date, startTime, endTime }, scansByStudent.get(student.id) ?? []),
      })).filter(({ checkInAt, checkOutAt }) => !walkIn || checkInAt || checkOutAt),
    })),
  };
}

export async function saveStudentAppointment(input: unknown, user: CurrentUser): Promise<ActionResult> {
  const parsed = appointmentInput.safeParse(input);
  if (!parsed.success) return { ok: false, message: "กรุณาตรวจหัวข้อนัดหมาย วันที่ และเวลาเริ่ม–สิ้นสุด" };
  if (user.role !== "ADMIN" && (user.role !== "TEACHER" || !user.staffId)) {
    return { ok: false, message: "บัญชีนี้ไม่มีสิทธิ์สร้างนัดหมายนักเรียน" };
  }
  const { date: iso, title, startTime, endTime, students } = parsed.data;
  const date = new Date(`${iso}T00:00:00Z`);
  const ids = [...new Set(students)];
  return prisma.$transaction(async (tx) => {
    const term = await findTerm(tx, date);
    if (!term) return { ok: false, message: "เลือกวันที่อยู่ในช่วงภาคเรียนเพื่อใช้บันทึกจากเครื่องสแกน" };
    const scope = eligibleStudents(term.id, user);
    if (ids.length > 0 && await tx.enrollment.count({ where: { ...scope, studentId: { in: ids } } }) !== ids.length) {
      return { ok: false, message: "เลือกนักเรียนที่ลงทะเบียนอยู่ในห้องที่คุณรับผิดชอบ" };
    }
    if (ids.length === 0 && !(await tx.enrollment.findFirst({ where: scope, select: { id: true } }))) {
      return { ok: false, message: "ยังไม่มีรายชื่อนักเรียนในห้องที่คุณรับผิดชอบ" };
    }
    const appointment = await tx.studentAppointment.create({ data: {
      date, title, startTime, endTime, walkIn: ids.length === 0, termId: term.id, createdById: user.id,
      participants: { createMany: { data: ids.map((studentId) => ({ studentId })) } },
    }, select: { id: true } });
    await tx.auditLog.create({ data: { actorId: user.id, action: "attendance.appointment.create",
      targetType: "studentAppointment", targetId: appointment.id, detail: `${iso} · ${startTime}–${endTime} · ${ids.length} คน` } });
    return { ok: true, message: "บันทึกนัดหมายแล้ว" };
  });
}
