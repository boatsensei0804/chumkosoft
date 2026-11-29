"use server";

import { revalidatePath } from "next/cache";
import { requireRoles } from "@/lib/dal";
import { runAction } from "@/lib/action-error";
import { archiveAcademicRecord } from "./archive-service";
import { isAcademicRecordKind, type AcademicArchiveResult } from "./types";

export async function archiveAcademicRecordAction(kind: string, id: string, token?: string): Promise<AcademicArchiveResult> {
  return runAction(async () => {
    const actor = await requireRoles(["ADMIN"]);
    if (!isAcademicRecordKind(kind) || typeof id !== "string" || !/^[\w-]{1,100}$/u.test(id)) {
      return { ok: false, message: "รายการไม่ถูกต้อง" };
    }
    if (token !== undefined && (typeof token !== "string" || !/^[a-f0-9]{64}$/u.test(token))) {
      return { ok: false, message: "กรุณาเปิดหน้าตรวจสอบรายการอีกครั้ง" };
    }
    const result = await archiveAcademicRecord(actor.id, kind, id, token);
    if (result.ok && token) revalidatePath("/dashboard", "layout");
    return result;
  });
}
