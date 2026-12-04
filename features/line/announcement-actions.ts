"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireRoles } from "@/lib/dal";
import { deliverLineAnnouncement, deleteLineAnnouncement, type AnnouncementResult } from "@/features/line/services/line-announcements";

const PATH = "/dashboard/line";

export async function checkLineAnnouncementStatusAction(requestKey: string): Promise<string> {
  const user = await requireRoles(["ADMIN"]);
  if (!z.uuid().safeParse(requestKey).success) return "ตรวจสถานะไม่ได้ กรุณาเปิดหน้าตรวจประกาศอีกครั้ง";
  const announcement = await prisma.lineAnnouncement.findUnique({
    where: { requestKey, createdById: user.id, kind: "NEWS", isDeleted: false },
    select: {
      recipientCount: true,
      batches: { select: { status: true, recipientCount: true } },
    },
  });
  if (!announcement) return "ยังไม่พบประกาศฉบับนี้ กรุณารอสักครู่แล้วตรวจอีกครั้ง หากจะลองส่งให้ใช้ฉบับเดิม";
  const count = (status: "ACCEPTED" | "FAILED") => announcement.batches
    .filter(batch => batch.status === status)
    .reduce((sum, batch) => sum + batch.recipientCount, 0);
  const accepted = count("ACCEPTED");
  const failed = count("FAILED");
  const summary = `LINE รับคำขอแล้ว ${accepted} จาก ${announcement.recipientCount} บัญชี`;
  if (failed) return `${summary} · ส่งไม่สำเร็จ ${failed} บัญชี`;
  return accepted === announcement.recipientCount ? summary : `${summary} · รอยืนยันผลที่เหลือ`;
}

export async function retryLineAnnouncementAction(id: string): Promise<AnnouncementResult> {
  const user = await requireRoles(["ADMIN"]);
  try {
    const result = await deliverLineAnnouncement(id, user.id);
    revalidatePath(PATH);
    return result;
  } catch (error) {
    unstable_rethrow(error);
    console.error("[retryLineAnnouncementAction]", error);
    return { ok: false, message: "ส่งต่อไม่สำเร็จ กรุณาตรวจรายการส่งก่อนลองอีกครั้ง" };
  }
}

export async function previewLineAudienceAction(audience: unknown): Promise<{ ok: boolean; message?: string; count: number; fingerprint: string; labels: string[] }> {
  await requireRoles(["ADMIN"]);
  try {
    const { resolveAnnouncementAudience } = await import("@/features/line/services/announcement-audience-service");
    const result = await resolveAnnouncementAudience(audience);
    return { ok: true, count: result.recipients.length, fingerprint: result.fingerprint, labels: result.labels };
  } catch (error) {
    unstable_rethrow(error);
    return { ok: false, message: "ตรวจผู้รับไม่สำเร็จ กรุณาโหลดหน้าใหม่และเลือกผู้รับอีกครั้ง", count: 0, fingerprint: "", labels: [] };
  }
}

export async function deleteLineAnnouncementAction(id: string): Promise<AnnouncementResult> {
  const user = await requireRoles(["ADMIN"]);
  try {
    const result = await deleteLineAnnouncement(id, user.id);
    if (result.ok) revalidatePath(PATH);
    return result;
  } catch (error) {
    unstable_rethrow(error);
    console.error("[deleteLineAnnouncementAction]", error);
    return { ok: false, message: "ลบประกาศไม่สำเร็จ กรุณาลองใหม่" };
  }
}
