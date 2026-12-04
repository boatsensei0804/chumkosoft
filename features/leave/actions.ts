"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { createTeacherLateRequest } from "@/features/leave/services/teacher-late-request";
import { requireRoles } from "@/lib/dal";
import { reviewLeaveRequest, retryLeaveAdvisorNotification, deleteLeaveRequest } from "@/features/leave/services/leave-review-service";

export async function reviewLeaveRequestAction(id: string, decision: "APPROVED" | "REJECTED", note: string): Promise<{ ok: boolean; message: string }> {
  const user = await requireRoles(["ADMIN", "TEACHER"]);
  try {
    if (decision !== "APPROVED" && decision !== "REJECTED") return { ok: false, message: "ผลการพิจารณาไม่ถูกต้อง" };
    const result = await reviewLeaveRequest(id, decision, note, user);
    if (result.ok) {
      revalidatePath("/dashboard/leave-requests");
      revalidatePath("/dashboard/line");
    }
    return result;
  } catch (error) {
    unstable_rethrow(error);
    console.error("[reviewLeaveRequestAction]", error);
    return { ok: false, message: "บันทึกผลคำขอลาไม่สำเร็จ กรุณาลองใหม่" };
  }
}

export async function retryLeaveAdvisorNotificationAction(id: string): Promise<{ ok: boolean; message: string }> {
  const user = await requireRoles(["ADMIN"]);
  try {
    const result = await retryLeaveAdvisorNotification(id, user);
    revalidatePath("/dashboard/leave-requests");
    return result;
  } catch (error) {
    unstable_rethrow(error);
    console.error("[retryLeaveAdvisorNotificationAction]", error);
    return { ok: false, message: "ส่งแจ้งเตือนซ้ำไม่สำเร็จ" };
  }
}

export async function deleteLeaveRequestAction(id: string): Promise<{ ok: boolean; message: string }> {
  const user = await requireRoles(["ADMIN"]);
  try {
    const result = await deleteLeaveRequest(id, user);
    if (result.ok) revalidatePath("/dashboard/leave-requests");
    return result;
  } catch (error) {
    unstable_rethrow(error);
    console.error("[deleteLeaveRequestAction]", error);
    return { ok: false, message: "ลบคำขอไม่สำเร็จ กรุณาลองใหม่" };
  }
}

export async function createTeacherLateRequestAction(form: FormData) {
  const user = await requireRoles(["ADMIN", "TEACHER"]);
  const text = (key: string) => {
    const value = form.get(key);
    return typeof value === "string" ? value : "";
  };
  try {
    const result = await createTeacherLateRequest({ studentId: text("studentId"), date: text("date"), time: text("time"), reason: text("reason") }, user);
    if (result.ok) revalidatePath("/dashboard/leave-requests");
    return result;
  } catch (error) {
    unstable_rethrow(error);
    console.error("[createTeacherLateRequestAction]", error);
    return { ok: false as const, message: "ยื่นคำขอไม่สำเร็จ กรุณาลองใหม่" };
  }
}
