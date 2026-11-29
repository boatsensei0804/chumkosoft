import "server-only";

import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import type { AcademicArchiveResult, AcademicRecordKind } from "./types";

const parents = {
  classroom: { table: "Classroom", reference: "classroomId" },
  course: { table: "Course", reference: "courseId" },
  room: { table: "Room", reference: "roomId" },
} as const;

const linkedRecords = { select: { id: true, term: { select: { id: true, name: true } } }, orderBy: { id: "asc" } } as const;

export async function archiveAcademicRecord(
  actorId: string, kind: AcademicRecordKind, id: string, token?: string,
): Promise<AcademicArchiveResult> {
  try {
    return await prisma.$transaction(async (tx) => {
      const { table, reference } = parents[kind];
      const parentTable = Prisma.raw(`"${table}"`);
      if (token) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('chumkosoft-admin-accounts', 0))`;
      const actor = await tx.user.findFirst({ where: { id: actorId, role: "ADMIN", isActive: true, isDeleted: false }, select: { id: true } });
      if (!actor) return { ok: false, message: "บัญชีนี้ไม่มีสิทธิ์จัดการระบบแล้ว" };

      const lock = token ? Prisma.sql`FOR UPDATE` : Prisma.empty;
      const [parent] = await tx.$queryRaw<{ code: string; isDeleted: boolean }[]>`
        SELECT code, "isDeleted" FROM ${parentTable} WHERE id = ${id} ${lock}
      `;
      if (!parent) return { ok: false, message: "ไม่พบรายการนี้" };
      const relation = { [reference]: id };
      const active = { isDeleted: false };
      const [offerings, slots, enrollments] = await Promise.all([
        tx.courseOffering.findMany({ ...linkedRecords, where: { ...relation, ...active } }),
        tx.timetableSlot.findMany({
          ...linkedRecords,
          where: {
            ...active,
            // Slots carry room/classroom IDs of their own as well as the offering.
            OR: [{ courseOffering: relation }, ...(kind === "course" ? [] : [relation])],
          },
        }),
        kind === "classroom" ? tx.enrollment.findMany({ ...linkedRecords, where: { classroomId: id, ...active } }) : [],
      ]);
      if (parent.isDeleted && !offerings.length && !slots.length && !enrollments.length) {
        return { ok: true, message: "รายการที่เกี่ยวข้องอยู่ในถังขยะแล้ว" };
      }
      const expected = createHash("sha256").update(JSON.stringify([kind, id, parent, offerings, slots, enrollments])).digest("hex");
      if (token !== expected) {
        const terms = new Map<string, NonNullable<AcademicArchiveResult["preview"]>["terms"][number]>();
        for (const [category, records] of Object.entries({ offerings, slots, enrollments }) as [
          "offerings" | "slots" | "enrollments", typeof offerings,
        ][]) {
          for (const { term } of records) {
            const entry = terms.get(term.id) ?? { ...term, offerings: 0, slots: 0, enrollments: 0 };
            entry[category]++;
            terms.set(term.id, entry);
          }
        }
        return {
          ok: false,
          message: token ? "รายการที่เกี่ยวข้องเปลี่ยนไป กรุณาตรวจสอบอีกครั้ง" : undefined,
          preview: {
            token: expected, offerings: offerings.length, slots: slots.length, enrollments: enrollments.length,
            terms: [...terms.values()].sort((first, second) => first.name.localeCompare(second.name, "th", { numeric: true })),
          },
        };
      }

      const data = { isDeleted: true, deletedAt: new Date() };
      const target = (records: { id: string }[]) => ({ id: { in: records.map((record) => record.id) }, ...active });
      if (slots.length) await tx.timetableSlot.updateMany({ where: target(slots), data });
      if (offerings.length) await tx.courseOffering.updateMany({ where: target(offerings), data });
      if (enrollments.length) await tx.enrollment.updateMany({ where: target(enrollments), data });
      if (!parent.isDeleted) {
        const code = `${parent.code}::deleted::${id}`;
        await tx.$executeRaw`UPDATE ${parentTable} SET "isDeleted" = true, "deletedAt" = ${data.deletedAt},
          "updatedAt" = ${data.deletedAt}, code = ${code} WHERE id = ${id}`;
      }
      await tx.auditLog.create({ data: {
        actorId, action: "academic.archive", targetType: kind, targetId: id,
        detail: `ย้ายไปถังขยะ · เปิดสอน ${offerings.length} · คาบ ${slots.length} · ลงทะเบียน ${enrollments.length}`,
      } });
      return { ok: true, message: "ย้ายรายการและข้อมูลที่เกี่ยวข้องไปถังขยะแล้ว" };
    }, token ? { isolationLevel: Prisma.TransactionIsolationLevel.Serializable } : undefined);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      return { ok: false, message: "ข้อมูลกำลังถูกแก้ไข กรุณาเปิดหน้าตรวจสอบแล้วลองใหม่" };
    }
    throw error;
  }
}
