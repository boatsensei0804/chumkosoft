"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireRoles } from "@/lib/dal";
import { STAFF_ROLES } from "@/features/auth/roles";
import { checkInStudent, checkOutStudent, correctSchoolEntry } from "@/features/attendance/services/school-entry-service";
import { runAction } from "@/lib/action-error";
import type { ActionResult } from "@/types/form";

const ATTENDANCE_PATH = "/dashboard/attendance";

export async function checkInAction(studentId: string, date: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireRoles(STAFF_ROLES);
    const result = await checkInStudent(studentId, date, user.role === "ADMIN" ? null : user.staffId ?? "__no_staff__", user.id);
    if (result.ok) revalidatePath(ATTENDANCE_PATH);
    return result;
  });
}

export async function checkOutAction(studentId: string, date: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireRoles(STAFF_ROLES);
    const result = await checkOutStudent(studentId, date, user.role === "ADMIN" ? null : user.staffId ?? "__no_staff__");
    if (result.ok) revalidatePath(ATTENDANCE_PATH);
    return result;
  });
}

const clockTime = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const correctionSchema = z.object({
  studentId: z.string().min(1).max(100), date: z.iso.date(),
  checkIn: clockTime, checkOut: z.union([clockTime, z.literal("")]),
  reason: z.string().trim().min(1).max(300),
  revision: z.union([z.iso.datetime(), z.literal("")]),
});

export async function correctSchoolEntryAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireRoles(STAFF_ROLES);
    const parsed = correctionSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) return { ok: false, message: "ตรวจเวลาเข้า–ออกและระบุเหตุผลก่อนบันทึก" };
    const result = await correctSchoolEntry(parsed.data, user.role === "ADMIN" ? null : user.staffId ?? "__no_staff__", user.id);
    if (result.ok) {
      revalidatePath(ATTENDANCE_PATH);
      revalidatePath("/dashboard/behavior");
    }
    return result;
  });
}
