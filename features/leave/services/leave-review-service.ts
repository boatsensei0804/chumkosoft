import "server-only";

import { lockLateBehaviorDay, refundApprovedLatePoints } from "@/features/behavior/services/late-points";
import { lockAbsenceRound, refundConfirmedAbsences } from "@/features/behavior/services/absence-records";
import { requestTitle, validArrivalTime } from "@/features/leave/request-kind";
import prisma from "@/lib/prisma";
import { leaveCard } from "@/features/leave/leave-card";
import { randomUUID } from "node:crypto";
import { LEAVE_RESULT_KIND, NOT_ATTEMPTED, sendTrackedLineDelivery } from "@/features/line/services/tracked-delivery";
import { logAudit } from "@/lib/audit";
import { notifyAdvisorsOfLeaveRequest } from "@/features/leave/services/line-leave-service";
import type { CurrentUser } from "@/lib/dal";

function daysInRange(start: Date, end: Date): Date[] {
  const dates: Date[] = [];
  for (let time = start.getTime(); time <= end.getTime(); time += 86_400_000) dates.push(new Date(time));
  return dates;
}

export async function reviewLeaveRequest(id: string, decision: "APPROVED" | "REJECTED", note: string, user: Pick<CurrentUser, "id" | "role" | "staffId">): Promise<{ ok: boolean; message: string }> {
  if (user.role !== "ADMIN" && (user.role !== "TEACHER" || !user.staffId)) {
    return { ok: false, message: "เฉพาะครูที่ปรึกษาหรือแอดมินเท่านั้นที่พิจารณาคำขอได้" };
  }
  if (decision !== "APPROVED" && decision !== "REJECTED") return { ok: false, message: "ผลการพิจารณาไม่ถูกต้อง" };
  if (typeof id !== "string" || !id || typeof note !== "string" || note.length > 500 || (decision === "REJECTED" && note.trim().length < 3)) return { ok: false, message: "กรุณาระบุเหตุผลเมื่อไม่อนุมัติ และตรวจข้อมูลอีกครั้ง" };
  const request = await prisma.leaveRequest.findUnique({ where: { id }, include: { student: { select: { firstName: true, lastName: true } }, classroom: { select: { advisors: { select: { staffId: true } } } } } });
  if (!request || request.isDeleted) return { ok: false, message: "ไม่พบคำขอลา" };
  if (user.role !== "ADMIN" && !request.classroom.advisors.some((advisor) => advisor.staffId === user.staffId)) {
    return { ok: false, message: "คุณไม่มีสิทธิ์พิจารณาคำขอลาห้องนี้" };
  }
  if (request.status !== "PENDING") return { ok: false, message: "คำขอนี้ถูกพิจารณาแล้ว กรุณาโหลดหน้าใหม่" };
  const dates = daysInRange(request.startDate, request.endDate);
  if (dates.length < 1 || dates.length > 31) return { ok: false, message: "ช่วงวันที่ลาไม่ถูกต้อง" };
  if (request.kind === "LATE" && (dates.length !== 1 || !validArrivalTime(request.expectedArrivalTime ?? ""))) return { ok: false, message: "ข้อมูลวันที่หรือเวลาขอมาสายไม่ถูกต้อง" };
  const statusText = decision === "APPROVED" ? "อนุมัติแล้ว" : "ไม่อนุมัติ";
  const dateLabel = (date: Date) => new Intl.DateTimeFormat("th-TH", { timeZone: "UTC", dateStyle: "medium" }).format(date);
  const reply = `${request.parentLineUserId === null ? "โรงเรียนยื่นคำขอแทน\n" : ""}${requestTitle(request.kind)} ${request.student.firstName} ${request.student.lastName}: ${statusText}\n${dateLabel(request.startDate)}${request.startDate.getTime() === request.endDate.getTime() ? "" : ` ถึง ${dateLabel(request.endDate)}`}${request.kind === "LATE" ? `\nคาดว่าจะถึง ${request.expectedArrivalTime} น.${decision === "APPROVED" ? "\nยกเว้นการหักคะแนนมาสายเฉพาะวันที่ขอ เวลามาถึงจริงยังบันทึกตามการสแกน" : ""}` : ""}${note.trim() ? `\nหมายเหตุ: ${note.trim()}` : ""}`;
  const card = leaveCard(statusText, reply, [{
    type: "postback", label: "ดูคำขอล่าสุด", data: "leave|history", displayText: "ดูคำขอล่าสุด",
  }], decision === "APPROVED" ? "success" : "danger", decision === "APPROVED" ? "approved" : "rejected");
  const result = await prisma.$transaction(async (tx) => {
    if (request.kind === "LATE" && decision === "APPROVED") await lockLateBehaviorDay(tx, request.termId, request.studentId, request.startDate);
    if (decision === "APPROVED" && request.kind !== "LATE") {
      for (const date of dates) await lockAbsenceRound(tx, request.termId, date);
      const [entries, rollCalls] = await Promise.all([
        tx.schoolEntry.findMany({ where: { studentId: request.studentId, date: { gte: request.startDate, lte: request.endDate }, checkInAt: { not: null }, isDeleted: false }, select: { date: true } }),
        tx.dailyAttendance.findMany({ where: { studentId: request.studentId, termId: request.termId, date: { gte: request.startDate, lte: request.endDate }, status: { in: ["PRESENT", "LATE"] }, isDeleted: false }, select: { date: true } }),
      ]);
      if (entries.length || rollCalls.length) return { ok: false as const, message: "มีวันที่นักเรียนมาเรียนหรือเช็คชื่อแล้ว กรุณาตรวจข้อมูลก่อนอนุมัติ" };
    }
    const changed = await tx.leaveRequest.updateMany({ where: { id, status: "PENDING", isDeleted: false }, data: {
      status: decision, reviewNote: note.trim() || null, reviewedByUserId: user.id, reviewedAt: new Date(),
    } });
    if (!changed.count) return { ok: false as const, message: "คำขอนี้ถูกพิจารณาแล้ว กรุณาโหลดหน้าใหม่" };
    if (decision === "APPROVED" && request.kind !== "LATE") {
      for (const date of dates) {
        await tx.dailyAttendance.upsert({
          where: { termId_studentId_date: { termId: request.termId, studentId: request.studentId, date } },
          create: { termId: request.termId, studentId: request.studentId, classroomId: request.classroomId, date,
            status: request.kind === "SICK" ? "SICK_LEAVE" : "PERSONAL_LEAVE", note: request.reason, recordedById: user.staffId },
          update: { status: request.kind === "SICK" ? "SICK_LEAVE" : "PERSONAL_LEAVE", note: request.reason,
            recordedById: user.staffId, autoAbsence: false, isDeleted: false, deletedAt: null },
        });
        await refundConfirmedAbsences(tx, request.termId, date, [request.studentId], "คืนคะแนนหลังอนุมัติใบลา", user.id);
      }
    }
    if (decision === "APPROVED" && request.kind === "LATE") await refundApprovedLatePoints(tx, request.termId, request.studentId, request.startDate, user.id);
    const studentLinks = request.parentLineUserId ? null : await tx.student.findFirst({
      where: { id: request.studentId, isDeleted: false },
      select: {
        guardians: { where: { isDeleted: false, lineUserId: { not: null } }, select: { lineUserId: true } },
        lineAccounts: { where: { lineUserId: { not: null } }, select: { lineUserId: true } },
      },
    });
    const recipients = request.parentLineUserId ? [request.parentLineUserId] : [...new Set(
      [...studentLinks?.guardians ?? [], ...studentLinks?.lineAccounts ?? []].flatMap(({ lineUserId }) => lineUserId ? [lineUserId] : []),
    )];
    const notifications = await Promise.all(recipients.map((recipientId) => tx.lineOutboundMessage.create({ data: {
      kind: LEAVE_RESULT_KIND, title: `${requestTitle(request.kind)} · ${statusText}`,
      body: JSON.stringify(card), recipientId, recipientLabel: "ผู้ปกครอง",
      retryKey: randomUUID(), status: "FAILED", errorCode: NOT_ATTEMPTED, attempts: 0,
    } })));
    return { ok: true as const, notifications, message: decision === "APPROVED" ? request.kind === "LATE" ? "อนุมัติขอมาสายและยกเว้นการหัก 10 คะแนนในวันที่ขอแล้ว" : "อนุมัติและบันทึกสถานะลาแล้ว" : "ไม่อนุมัติคำขอแล้ว" };
  });
  if (!result.ok) return result;
  await logAudit({ actorId: user.id, action: decision === "APPROVED" ? "leave.request.approve" : "leave.request.reject", targetType: "leaveRequest", targetId: id });
  if (!result.notifications.length) return { ok: true, message: `${result.message} · นักเรียนยังไม่มีผู้ปกครองที่ผูก LINE` };
  const deliveries = await Promise.allSettled(result.notifications.map(sendTrackedLineDelivery));
  if (deliveries.every((delivery) => delivery.status === "fulfilled" && delivery.value.ok)) return { ok: true, message: result.message };
  return { ok: true, message: `${result.message} แต่ยังยืนยันการแจ้งผู้ปกครองไม่ได้ ดูหรือส่งต่อได้ที่ประวัติการส่ง LINE` };
}

export async function retryLeaveAdvisorNotification(id: string, user: CurrentUser): Promise<{ ok: boolean; message: string }> {
  if (user.role !== "ADMIN") return { ok: false, message: "เฉพาะแอดมินเท่านั้นที่ส่งแจ้งเตือนซ้ำได้" };
  const request = await prisma.leaveRequest.findUnique({ where: { id }, select: { status: true, isDeleted: true } });
  if (!request || request.isDeleted || request.status !== "PENDING") return { ok: false, message: "ส่งซ้ำได้เฉพาะคำขอที่รอพิจารณา" };
  const result = await notifyAdvisorsOfLeaveRequest(id);
  return { ok: result.accepted, message: result.accepted ? "LINE รับคำขอแจ้งครูที่ปรึกษาแล้ว" : result.code === "NO_LINKED_ADVISOR" ? "ครูที่ปรึกษายังไม่เชื่อม LINE" : "แจ้งครูผ่าน LINE ไม่สำเร็จ กรุณาตรวจการตั้งค่าและลองอีกครั้ง" };
}

/** Hides requests without reversing attendance or an approved late exemption. */
export async function deleteLeaveRequest(id: string, user: CurrentUser): Promise<{ ok: boolean; message: string }> {
  if (user.role !== "ADMIN") return { ok: false, message: "เฉพาะแอดมินเท่านั้นที่ลบคำขอได้" };
  if (typeof id !== "string" || !id || id.length > 150) return { ok: false, message: "คำขอไม่ถูกต้อง" };
  const changed = await prisma.$transaction(async tx => {
    const result = await tx.leaveRequest.updateMany({ where: { id, isDeleted: false }, data: { isDeleted: true, deletedAt: new Date(), deletedByUserId: user.id } });
    if (result.count) await tx.auditLog.create({ data: { actorId: user.id, action: "leave.request.delete", targetType: "leaveRequest", targetId: id, detail: "นำออกจากรายการและรายงาน โดยคงผลเช็กชื่อและคะแนนเดิม" } });
    return result.count;
  });
  return changed ? { ok: true, message: "ลบคำขอจากรายการและสรุปแล้ว ผลเช็กชื่อและคะแนนเดิมยังคงอยู่" } : { ok: false, message: "ไม่พบคำขอ หรือคำขอนี้ถูกลบแล้ว" };
}
