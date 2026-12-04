import "server-only";

import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";

type PendingRequest = Prisma.LeaveRequestUncheckedCreateInput & { startDate: Date; endDate: Date };

export async function savePendingLeaveRequest(data: PendingRequest) {
  return prisma.$transaction(async (tx) => {
    // Serialize submissions from the web and LINE for the same student.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`leave-request:${data.studentId}`}, 0))`;

    const existing = await tx.leaveRequest.findUnique({ where: { lineMessageId: data.lineMessageId }, select: { id: true, isDeleted: true } });
    if (existing) return existing.isDeleted
      ? { ok: false as const, message: "คำขอนี้ถูกนำออกจากรายการแล้ว กรุณาแจ้งคำขอใหม่หรือติดต่อโรงเรียน" }
      : { ok: true as const, id: existing.id, existing: true };

    if (data.kind === "LATE" && data.parentLineUserId) {
      const arrived = await tx.schoolEntry.findFirst({ where: { studentId: data.studentId, date: data.startDate, checkInAt: { not: null }, isDeleted: false }, select: { id: true } });
      if (arrived) return { ok: false as const, message: "มีบันทึกเข้าโรงเรียนแล้วในวันที่ขอ กรุณาติดต่อครูที่ปรึกษาเพื่อพิจารณา" };
    }
    const overlap = await tx.leaveRequest.findFirst({ where: {
      studentId: data.studentId, OR: [{ status: "PENDING", isDeleted: false }, { status: "APPROVED" }],
      startDate: { lte: data.endDate }, endDate: { gte: data.startDate },
    }, select: { id: true } });
    if (overlap) return { ok: false as const, message: "มีคำขอลาหรือขอมาสายของนักเรียนคนนี้ในช่วงวันที่เลือกอยู่แล้ว" };
    const request = await tx.leaveRequest.create({ data, select: { id: true } });
    return { ok: true as const, id: request.id, existing: false };
  });
}
