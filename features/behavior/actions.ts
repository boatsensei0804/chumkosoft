"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { requireRoles } from "@/lib/dal";
import { runAction } from "@/lib/action-error";
import { validReportDate } from "@/features/leave/daily-report";
import { runAbsenceRound, saveAbsenceSettings } from "@/features/behavior/services/absence-service";
import type { ActionResult } from "@/types/form";
import { addManualBehaviorPoints, updateManualBehaviorPoints, deleteManualBehaviorPoints } from "@/features/behavior/services/behavior-service";

export async function addBehaviorPointsAction(input: { studentId: string; direction: "ADD" | "DEDUCT"; points: number; title: string; note: string; requestId: string }): Promise<{ ok: boolean; message: string }> {
  const user = await requireRoles(["ADMIN", "TEACHER"]);
  try {
    const result = await addManualBehaviorPoints(input, user);
    if (result.ok) revalidatePath("/dashboard/behavior");
    return result;
  } catch (error) {
    unstable_rethrow(error);
    console.error("[addBehaviorPointsAction]", error);
    return { ok: false, message: "บันทึกคะแนนไม่สำเร็จ กรุณาลองใหม่" };
  }
}

export async function updateBehaviorPointsAction(input: { id: string; direction: "ADD" | "DEDUCT"; points: number; title: string; note: string }): Promise<{ ok: boolean; message: string }> {
  const user = await requireRoles(["ADMIN", "TEACHER"]);
  try {
    const result = await updateManualBehaviorPoints(input, user);
    if (result.ok) revalidatePath("/dashboard/behavior");
    return result;
  } catch (error) {
    unstable_rethrow(error);
    console.error("[updateBehaviorPointsAction]", error);
    return { ok: false, message: "แก้ไขคะแนนไม่สำเร็จ กรุณาลองใหม่" };
  }
}

export async function deleteBehaviorPointsAction(id: string): Promise<{ ok: boolean; message: string }> {
  const user = await requireRoles(["ADMIN", "TEACHER"]);
  try {
    const result = await deleteManualBehaviorPoints(id, user);
    if (result.ok) revalidatePath("/dashboard/behavior");
    return result;
  } catch (error) {
    unstable_rethrow(error);
    console.error("[deleteBehaviorPointsAction]", error);
    return { ok: false, message: "ลบรายการคะแนนไม่สำเร็จ กรุณาลองใหม่" };
  }
}

export async function updateAbsenceSettingsAction(input: unknown): Promise<ActionResult> {
  const user = await requireRoles(["ADMIN"]);
  return runAction(async () => {
    const result = await saveAbsenceSettings(input, user.id);
    if (result.ok) revalidatePath("/dashboard/behavior");
    return result;
  });
}

export async function reviewAbsenceRoundAction(date?: string): Promise<ActionResult> {
  const user = await requireRoles(["ADMIN"]);
  return runAction(async () => {
    if (date !== undefined && (typeof date !== "string" || !validReportDate(date))) {
      return { ok: false, message: "วันที่ไม่ถูกต้อง" };
    }
    const result = await runAbsenceRound({ actorId: user.id, reviewDate: date ? new Date(`${date}T00:00:00Z`) : undefined });
    revalidatePath("/dashboard/behavior");
    revalidatePath("/dashboard/attendance");
    revalidatePath("/dashboard");
    if (result.status === "completed") return { ok: true, message: `ตรวจรอบเรียบร้อย มีรายการหักคะแนนเมื่อปิดรอบ ${result.count ?? 0} คน` };
    if (result.status === "held") return { ok: false, message: "เครื่องสแกนยังไม่พร้อม กรุณาตรวจการเชื่อมต่อและรอผลซิงก์ก่อนลองใหม่" };
    return { ok: false, message: "ยังไม่มีรอบที่ตรวจได้ กรุณาตรวจเวลา วันเรียน และสถานะของกฎ" };
  });
}
