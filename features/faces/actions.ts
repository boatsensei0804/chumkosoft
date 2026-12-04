"use server";

import { revalidatePath } from "next/cache";
import { requireRoles } from "@/lib/dal";
import { removeFaceTemplate, setFaceConsent } from "@/features/faces/services/face-service";
import { runAction } from "@/lib/action-error";
import type { ActionResult } from "@/types/form";

const FACES_PATH = "/dashboard/faces";

export async function uploadFaceAction(_formData: FormData): Promise<ActionResult> {
  await requireRoles(["ADMIN"]);
  return { ok: false, message: "ยกเลิกการอัปโหลดรูปผ่านเว็บแล้ว กรุณาลงทะเบียนบนเครื่องสแกน" };
}

export async function deleteFaceTemplateAction(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireRoles(["ADMIN"]);
    const result = await removeFaceTemplate(id, user.id);
    if (result.ok) {
      revalidatePath(FACES_PATH);
    }
    return result;
  });
}

export async function setFaceConsentAction(studentId: string, consent: boolean): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireRoles(["ADMIN"]);
    if (typeof studentId !== "string" || !studentId.trim() || typeof consent !== "boolean") {
      return { ok: false, message: "ข้อมูลความยินยอมไม่ถูกต้อง" };
    }
    const result = await setFaceConsent(studentId, consent, user.id);
    if (result.ok) {
      revalidatePath(FACES_PATH);
      revalidatePath(`/dashboard/students/${encodeURIComponent(studentId)}`);
    }
    return result;
  });
}
