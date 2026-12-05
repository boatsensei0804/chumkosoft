import "server-only";

import { randomUUID } from "node:crypto";
import { validReportDate } from "@/features/leave/daily-report";
import { validArrivalTime } from "@/features/leave/request-kind";
import { logAudit } from "@/lib/audit";
import type { CurrentUser } from "@/lib/dal";
import prisma from "@/lib/prisma";
import { savePendingLeaveRequest } from "./create-pending-leave-request";
import { notifyAdvisorsOfLeaveRequest } from "./line-leave-service";

type Staff = Pick<CurrentUser, "id" | "role" | "staffId">;
type LateInput = ({ studentId: string } | { studentCode: string }) & { date: string; time: string; reason: string };

async function activeTerm() {
  return prisma.term.findFirst({
    where: { isActive: true, isDeleted: false, academicYear: { isActive: true, isDeleted: false } },
    select: { id: true, startDate: true, endDate: true },
  });
}

function enrollmentScope(termId: string, user: Staff) {
  return {
    termId, status: "ACTIVE" as const, isDeleted: false, student: { isDeleted: false },
    classroom: { isDeleted: false, ...(user.role !== "ADMIN" && { advisors: { some: { staffId: user.staffId ?? "__no_staff__" } } }) },
  };
}

export async function getTeacherLateForm(user: Staff, selection?: { studentId: string } | { skip: number; take: number }) {
  const term = await activeTerm();
  if (!term) return null;
  const enrollments = await prisma.enrollment.findMany({
    where: { ...enrollmentScope(term.id, user), ...(selection && "studentId" in selection ? { studentId: selection.studentId } : {}) },
    ...(selection && "skip" in selection ? { skip: selection.skip, take: selection.take } : {}),
    select: { student: { select: { id: true, studentCode: true, firstName: true, lastName: true } }, classroom: { select: { code: true } } },
    orderBy: [{ classroom: { code: "asc" } }, { student: { studentCode: "asc" } }],
  });
  return {
    start: term.startDate.toISOString().slice(0, 10),
    end: term.endDate.toISOString().slice(0, 10),
    students: enrollments.map(({ student, classroom }) => ({
      id: student.id, label: `${student.studentCode} · ${student.firstName} ${student.lastName} · ห้อง ${classroom.code}`,
    })),
  };
}

export async function createTeacherLateRequest(input: LateInput, user: Staff, lineMessageId?: string) {
  if (user.role !== "ADMIN" && (user.role !== "TEACHER" || !user.staffId)) {
    return { ok: false as const, message: "เฉพาะครูที่ปรึกษาหรือผู้ดูแลระบบเท่านั้นที่ยื่นคำขอแทนได้" };
  }
  const reason = input.reason.trim();
  const studentKey = "studentId" in input ? input.studentId : input.studentCode;
  if (!studentKey || studentKey.length > 100 || !validReportDate(input.date) || !validArrivalTime(input.time) || reason.length < 3 || reason.length > 500) {
    return { ok: false as const, message: "กรุณาเลือกนักเรียน ระบุวันที่ เวลาที่คาดว่าจะถึง และกรอกเหตุผล 3–500 ตัวอักษร" };
  }
  const term = await activeTerm();
  if (!term || input.date < term.startDate.toISOString().slice(0, 10) || input.date > term.endDate.toISOString().slice(0, 10)) {
    return { ok: false as const, message: "วันที่ขอมาสายต้องอยู่ในภาคเรียนปัจจุบัน" };
  }
  const enrollment = await prisma.enrollment.findFirst({
    where: { ...enrollmentScope(term.id, user), ...("studentId" in input ? { studentId: input.studentId } : { student: { isDeleted: false, studentCode: input.studentCode } }) },
    select: { studentId: true, classroomId: true, classroom: { select: { advisors: { select: { staff: { select: { lineUserId: true, isDeleted: true } } } } } } },
  });
  if (!enrollment) return { ok: false as const, message: "ไม่พบนักเรียนในห้องที่คุณมีสิทธิ์ดูแล" };
  const date = new Date(`${input.date}T00:00:00Z`);
  const result = await savePendingLeaveRequest({
    studentId: enrollment.studentId, termId: term.id, classroomId: enrollment.classroomId,
    parentLineUserId: null, submittedByUserId: user.id, lineMessageId: lineMessageId ? `staff:line:${user.id}:${lineMessageId}` : `staff:${randomUUID()}`,
    kind: "LATE", expectedArrivalTime: input.time, startDate: date, endDate: date, reason, status: "PENDING",
    advisorLineTargets: [...new Set(enrollment.classroom.advisors.flatMap(({ staff }) =>
      !staff.isDeleted && staff.lineUserId ? [staff.lineUserId] : [],
    ))],
    advisorNotifyRetryKey: randomUUID(),
  });
  if (!result.ok) return result;
  if (!result.existing) await logAudit({ actorId: user.id, action: "leave.request.submit-for-student", targetType: "leaveRequest", targetId: result.id });
  try {
    const delivery = await notifyAdvisorsOfLeaveRequest(result.id);
    if (delivery.accepted) return { ok: true as const, message: "ยื่นคำขอมาสายแทนแล้ว รอพิจารณา" };
  } catch {
    console.error("[teacher late request] Unable to notify advisor");
  }
  return { ok: true as const, message: "ยื่นคำขอแล้ว ครูเปิดรายการรอตรวจได้ ระบบยังยืนยันการแจ้งเตือน LINE ไม่ได้" };
}
