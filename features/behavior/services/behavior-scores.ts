import "server-only";

import prisma from "@/lib/prisma";
import { behaviorScore } from "@/features/behavior/behavior-score";

export async function getBehaviorScores(termId: string, studentIds: string[]): Promise<Map<string, number>> {
  if (!studentIds.length) return new Map();
  const totals = await prisma.behaviorPointEntry.groupBy({
    by: ["studentId"], where: { termId, studentId: { in: [...new Set(studentIds)] } }, _sum: { delta: true },
  });
  return new Map(totals.map((row) => [row.studentId, behaviorScore(row._sum.delta ?? 0)]));
}
