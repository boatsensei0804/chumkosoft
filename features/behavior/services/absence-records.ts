import "server-only";
import type { Prisma } from "@prisma/client";

const absenceDay = (date: Date) => date.toISOString().slice(0, 10);

export function absenceSourceKey(termId: string, studentId: string, date: Date): string {
  return `absence:${termId}:${studentId}:${absenceDay(date)}`;
}

/** Serialize the daily decision with updates from the gate, teachers and leave approvals. */
export async function lockAbsenceRound(tx: Prisma.TransactionClient, termId: string, date: Date): Promise<void> {
  const key = `behavior-absence:${termId}:${absenceDay(date)}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}

/** Caller holds the round lock. Explicit roll-call records are preserved. */
export async function refundConfirmedAbsences(
  tx: Prisma.TransactionClient,
  termId: string,
  date: Date,
  studentIds: string[],
  reason: string,
  actorUserId?: string,
): Promise<void> {
  if (studentIds.length === 0) return;

  const changed = await tx.behaviorPointEntry.updateMany({
    where: {
      source: "ABSENCE_ENTRY",
      sourceKey: { in: studentIds.map((studentId) => absenceSourceKey(termId, studentId, date)) },
      delta: { lt: 0 },
    },
    data: { delta: 0, note: `${absenceDay(date)} · ${reason}`, actorUserId: actorUserId ?? null },
  });
  if (!changed.count) return;

  await tx.dailyAttendance.updateMany({
    where: { termId, date, studentId: { in: studentIds }, autoAbsence: true, isDeleted: false },
    data: { autoAbsence: false, isDeleted: true, deletedAt: new Date() },
  });
  await tx.auditLog.create({ data: {
    actorId: actorUserId ?? null,
    action: "behavior.absence.refund",
    targetType: "term",
    targetId: termId,
    detail: `${absenceDay(date)} · ${changed.count} รายการ · ${reason}`,
  } });
}

/** Caller holds the round lock before saving the arrival. */
export async function reconcileGateAbsence(
  tx: Prisma.TransactionClient, termId: string, studentId: string, date: Date, actorUserId?: string,
): Promise<void> {
  await refundConfirmedAbsences(tx, termId, date, [studentId], "คืนคะแนนหลังพบเวลาเข้าโรงเรียน", actorUserId);
}
