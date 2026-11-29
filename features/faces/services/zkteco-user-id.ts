import "server-only";

import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";

export const admsUserIdPattern = /^\d{1,9}$/u;

export async function findStudentCodesByUserId(pins: string[], db: Pick<Prisma.TransactionClient, "student"> = prisma) {
  const candidates = pins.flatMap((pin) => {
    const codes = [pin];
    for (let position = 1; position < pin.length; position++) {
      codes.push(`${pin.slice(0, position)}-${pin.slice(position)}`);
    }
    return codes;
  });
  const students = candidates.length ? await db.student.findMany({
    where: { isDeleted: false, studentCode: { in: candidates } },
    select: { studentCode: true },
  }) : [];
  const codesByPin = new Map<string, string | null>();
  for (const { studentCode } of students) {
    const pin = studentCode.replace("-", "");
    codesByPin.set(pin, codesByPin.has(pin) ? null : studentCode);
  }
  return codesByPin;
}
