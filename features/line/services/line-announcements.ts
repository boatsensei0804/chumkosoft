import { isLinePushEnabled } from "./line-delivery-settings";
import "server-only";

import { randomUUID } from "node:crypto";
import type { LineAnnouncementKind } from "@prisma/client";
import prisma from "@/lib/prisma";
import { isLineConfigured, sendLineMessageToUsers } from "@/lib/line";
import { logAudit } from "@/lib/audit";
import { announcementText } from "@/features/line/announcement-text";
import type { AnnouncementAudience } from "@/features/line/announcement-audience";
import { resolveAnnouncementAudience, recipientFingerprint } from "./announcement-audience-service";
import { putObject, removeObject } from "@/lib/minio";
import { prepareAnnouncementImage } from "./announcement-image-service";
import { announcementImageMessage, DEFAULT_IMAGE_ANNOUNCEMENT_TITLE } from "@/features/line/announcement-image";
import { announcementCard } from "@/features/line/announcement-card";
import { isLineRetryExpired } from "@/features/line/retry-window";

const BATCH_SIZE = 500;

export interface AnnouncementInput {
  requestKey: string;
  kind: LineAnnouncementKind;
  title: string;
  body: string;
  expectedRecipients: number;
  audience: AnnouncementAudience;
  expectedRecipientFingerprint: string;
}

export interface AnnouncementResult {
  ok: boolean;
  message: string;
  id?: string;
  accepted?: number;
  remaining?: number;
}

/** The user ID list is never sent to the browser. One LINE account may appear
 * under several students or as both a guardian and a teacher. */
async function linkedLineUserIds(): Promise<string[]> {
  const [guardians, studentAccounts, staff] = await Promise.all([
    prisma.guardian.findMany({ where: { isDeleted: false, student: { isDeleted: false }, lineUserId: { not: null } }, select: { lineUserId: true } }),
    prisma.studentLineAccount.findMany({ where: { student: { isDeleted: false }, lineUserId: { not: null } }, select: { lineUserId: true } }),
    prisma.staff.findMany({ where: { isDeleted: false, lineUserId: { not: null } }, select: { lineUserId: true } }),
  ]);
  return [...new Set([...guardians, ...studentAccounts, ...staff].flatMap((row) => row.lineUserId ? [row.lineUserId] : []))].sort();
}

export async function getLinkedLineRecipientCount(): Promise<number> {
  return (await linkedLineUserIds()).length;
}

export async function listLineAnnouncements() {
  return prisma.lineAnnouncement.findMany({
    where: { isDeleted: false },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: {
      id: true, kind: true, title: true, body: true, imageId: true, recipientCount: true, createdAt: true,
      batches: { select: { id: true, status: true, recipientCount: true, errorCode: true } },
    },
  });
}

export async function createAndSendLineAnnouncement(input: AnnouncementInput, actorId: string, imageFile?: File): Promise<AnnouncementResult> {
  if (input.kind !== "NEWS") return { ok: false, message: "เลิกใช้ประกาศประเภทเหตุฉุกเฉินแล้ว" };
  const body = input.body.trim();
  const title = input.title.trim() || (body ? "" : DEFAULT_IMAGE_ANNOUNCEMENT_TITLE);
  if (!body && !imageFile) return { ok: false, message: "กรุณาแนบรูปหรือกรอกรายละเอียดประกาศ" };
  if (!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(input.requestKey) ||
      title.length < 1 || title.length > 120 || body.length > 3000 ||
      announcementText(input.kind, title, body).length > 5000) {
    return { ok: false, message: "กรุณาตรวจสอบประเภท หัวข้อ และเนื้อหาประกาศ" };
  }
  if (!isLineConfigured()) return { ok: false, message: "ยังไม่ได้ตั้งค่า LINE Channel access token บนเซิร์ฟเวอร์" };
  if (!(await isLinePushEnabled())) return { ok: false, message: "พักการส่ง LINE อยู่ กรุณาเปิดการส่งก่อน" };

  let image: Awaited<ReturnType<typeof prepareAnnouncementImage>> | null = null;
  if (imageFile) {
    try { image = await prepareAnnouncementImage(imageFile); }
    catch (error) { return { ok: false, message: error instanceof Error ? error.message : "ตรวจรูปไม่สำเร็จ" }; }
  }

  const existing = await prisma.lineAnnouncement.findUnique({ where: { requestKey: input.requestKey }, select: { id: true, kind: true, title: true, body: true, imageSha256: true, isDeleted: true, batches: { select: { recipients: true } } } });
  if (existing) {
    if (existing.isDeleted) return { ok: false, message: "ประกาศนี้ถูกลบแล้ว ไม่สามารถส่งซ้ำได้" };
    const savedRecipients = existing.batches.flatMap((batch) => Array.isArray(batch.recipients) ? batch.recipients.filter((value): value is string => typeof value === "string") : []);
    if (recipientFingerprint(savedRecipients) !== input.expectedRecipientFingerprint) return { ok: false, message: "กลุ่มผู้รับไม่ตรงกับประกาศเดิม กรุณาตรวจรายการส่งก่อนสร้างใหม่" };
    if (existing.kind !== input.kind || existing.title !== title || existing.body !== body || existing.imageSha256 !== (image?.digest ?? null)) {
      return { ok: false, message: "ข้อความหรือรูปประกาศเปลี่ยนไป กรุณาตรวจรายการส่งเดิมก่อนสร้างประกาศใหม่" };
    }
    return deliverLineAnnouncement(existing.id, actorId);
  }

  const resolved = await resolveAnnouncementAudience(input.audience);
  const recipients = resolved.recipients;
  if (recipients.length === 0) return { ok: false, message: "ยังไม่มีบัญชี LINE ที่เชื่อมกับนักเรียนหรือครู" };
  if (recipients.length !== input.expectedRecipients || resolved.fingerprint !== input.expectedRecipientFingerprint) {
    return { ok: false, message: "จำนวนผู้รับเปลี่ยนไป กรุณาโหลดหน้านี้ใหม่เพื่อตรวจจำนวนก่อนส่ง" };
  }
  const chunks = Array.from({ length: Math.ceil(recipients.length / BATCH_SIZE) }, (_, index) => recipients.slice(index * BATCH_SIZE, (index + 1) * BATCH_SIZE));
  const imageId = image ? randomUUID() : null;
  const imageKey = imageId ? `announcements/${imageId}/original.jpg` : null;
  const imagePreviewKey = imageId ? `announcements/${imageId}/preview.jpg` : null;
  if (image && imageKey && imagePreviewKey) {
    try {
      await putObject(imageKey, image.original, "image/jpeg");
      await putObject(imagePreviewKey, image.preview, "image/jpeg");
    } catch {
      await Promise.all([removeObject(imageKey), removeObject(imagePreviewKey)]);
      return { ok: false, message: "อัปโหลดรูปไม่สำเร็จ ยังไม่ได้ส่งประกาศ กรุณาลองใหม่" };
    }
  }
  let announcement: { id: string };
  try {
    announcement = await prisma.lineAnnouncement.create({
      data: {
        requestKey: input.requestKey,
        kind: input.kind,
        title,
        body,
        imageId, imageKey, imagePreviewKey, imageSha256: image?.digest ?? null,
        recipientCount: recipients.length,
        createdById: actorId,
        batches: { create: chunks.map((to, batchNumber) => ({ batchNumber, recipients: to, recipientCount: to.length, retryKey: randomUUID() })) },
      },
      select: { id: true },
    });
  } catch (error) {
    // Resolve a concurrent retry before deleting media. If the DB is unreachable,
    // retain the objects rather than risk removing media from a committed row.
    const saved = await prisma.lineAnnouncement.findUnique({ where: { requestKey: input.requestKey }, select: { imageKey: true } });
    if (imageKey && imagePreviewKey && saved?.imageKey !== imageKey) await Promise.all([removeObject(imageKey), removeObject(imagePreviewKey)]);
    if (saved) return createAndSendLineAnnouncement(input, actorId, imageFile);
    throw error;
  }
  await logAudit({ actorId, action: "line.announcement.create", targetType: "lineAnnouncement", targetId: announcement.id, detail: `${input.kind} · ${recipients.length} recipients` });
  return deliverLineAnnouncement(announcement.id, actorId);
}

export async function deliverLineAnnouncement(id: string, actorId: string): Promise<AnnouncementResult> {
  if (!isLineConfigured()) return { ok: false, message: "ยังไม่ได้ตั้งค่า LINE Channel access token บนเซิร์ฟเวอร์" };
  if (!(await isLinePushEnabled())) return { ok: false, message: "พักการส่ง LINE อยู่ กรุณาเปิดการส่งก่อน" };
  const announcement = await prisma.lineAnnouncement.findUnique({
    where: { id },
    include: { batches: { orderBy: { batchNumber: "asc" } } },
  });
  if (!announcement || announcement.isDeleted) return { ok: false, message: "ไม่พบประกาศนี้หรือประกาศถูกลบแล้ว" };
  if (announcement.kind !== "NEWS") return { ok: false, message: "เลิกใช้ประกาศประเภทเหตุฉุกเฉินแล้ว" };
  let paused = false;
  let expired = false;
  const image = announcement.imageId ? announcementImageMessage(announcement.imageId) : null;
  if (!announcement.body && !image) return { ok: false, id, message: "ไม่พบรูปหรือข้อความของประกาศนี้" };
  const card = announcement.body ? announcementCard(announcement.kind, announcement.title, announcement.body) : null;
  const messages = [...(card ? [card] : []), ...(image ? [image] : [])];
  for (const batch of announcement.batches) {
    if (batch.status === "ACCEPTED") continue;
    const current = await prisma.lineAnnouncement.findUnique({ where: { id }, select: { isDeleted: true } });
    if (!current || current.isDeleted) return { ok: false, message: "ประกาศถูกลบแล้ว ไม่ส่งรายการที่เหลือต่อ" };
    if (isLineRetryExpired(announcement.createdAt)) { expired = true; break; }
    const recipients = Array.isArray(batch.recipients) ? batch.recipients.filter((value): value is string => typeof value === "string") : [];
    const result = await sendLineMessageToUsers(recipients, messages.length === 1 ? messages[0] : messages, batch.retryKey);
    if (result.code === "SENDING_PAUSED") { paused = true; break; }
    await prisma.lineAnnouncementBatch.updateMany({
      where: { id: batch.id, status: { not: "ACCEPTED" } },
      data: { status: result.accepted ? "ACCEPTED" : "FAILED", errorCode: result.accepted ? null : result.code },
    });
    // Stop at the first error so a quota or token failure does not spam LINE.
    if (!result.accepted) break;
  }
  const latest = await prisma.lineAnnouncementBatch.findMany({ where: { announcementId: id }, select: { status: true, recipientCount: true } });
  const accepted = latest.filter((batch) => batch.status === "ACCEPTED").reduce((sum, batch) => sum + batch.recipientCount, 0);
  const remaining = announcement.recipientCount - accepted;
  await logAudit({ actorId, action: "line.announcement.send", targetType: "lineAnnouncement", targetId: id, detail: `accepted ${accepted}/${announcement.recipientCount}` });
  return {
    ok: remaining === 0,
    id,
    accepted,
    remaining,
    message: remaining === 0 ? `LINE รับคำขอส่งถึง ${accepted} บัญชีแล้ว`
      : expired ? `หมดเวลาส่งต่อ 24 ชั่วโมง · LINE รับคำขอแล้ว ${accepted} บัญชี เหลือ ${remaining} บัญชี กรุณาตรวจสถานะเดิมก่อนแจ้งผู้รับอีกครั้ง`
      : paused ? `พักการส่ง LINE แล้ว รับคำขอไปแล้ว ${accepted} บัญชี เหลือ ${remaining} บัญชีที่ยังไม่ส่ง`
      : `LINE รับคำขอส่งแล้ว ${accepted} บัญชี ยังไม่สำเร็จ ${remaining} บัญชี ตรวจรายการและลองส่งต่อได้`,
  };
}

/** Hide the record while preserving request keys and delivery receipts against replay. */
export async function deleteLineAnnouncement(id: string, actorId: string): Promise<AnnouncementResult> {
  if (typeof id !== "string" || !id || id.length > 150) return { ok: false, message: "รหัสประกาศไม่ถูกต้อง" };
  const changed = await prisma.lineAnnouncement.updateMany({ where: { id, isDeleted: false }, data: { isDeleted: true, deletedAt: new Date() } });
  if (changed.count) await logAudit({ actorId, action: "line.announcement.delete", targetType: "lineAnnouncement", targetId: id });
  return { ok: true, message: "ลบประกาศออกจากรายการแล้ว ข้อความที่ส่งไปใน LINE จะยังอยู่" };
}
