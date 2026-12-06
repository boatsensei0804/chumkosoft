import "server-only";

import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { isNonInstructionDay } from "@/features/behavior/absence-policy";

export async function schoolHolidayDates(db: Pick<Prisma.TransactionClient, "behaviorAbsenceRule"> = prisma) {
  const rule = await db.behaviorAbsenceRule.findUnique({ where: { id: 1 }, select: { excludedDates: true } });
  return rule?.excludedDates ?? [];
}

export async function isSchoolScanHoliday(date: Date, db: Pick<Prisma.TransactionClient, "behaviorAbsenceRule"> = prisma) {
  return isNonInstructionDay(date, []) || isNonInstructionDay(date, await schoolHolidayDates(db));
}
