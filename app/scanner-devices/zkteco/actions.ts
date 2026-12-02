"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRoles } from "@/lib/dal";
import { runAction } from "@/lib/action-error";
import type { ActionResult } from "@/types/form";
import { admsDeviceSchema, registeredAdmsDevices, saveAdmsDevice, setAdmsDeviceEnabled } from "@/features/faces/services/zkteco-devices";
import { admsUserIdPattern, findStudentCodesByUserId } from "@/features/faces/services/zkteco-user-id";
import { parseScannerUserIds } from "@/features/faces/zkteco-inventory";
import prisma from "@/lib/prisma";
import { readScannerVerification, startScannerVerification, stopScannerVerification } from "@/features/faces/services/zkteco-verification";

export type AdmsUserIdCheck =
  | { status: "error"; message: string }
  | { status: "missing"; userId: string }
  | { status: "ambiguous"; userId: string }
  | { status: "matched"; userId: string; studentCode: string; studentName: string };

export async function checkAdmsUserIdAction(_previous: AdmsUserIdCheck | null, form: FormData): Promise<AdmsUserIdCheck> {
  await requireRoles(["ADMIN"]);
  const parsed = z.object({
    deviceId: z.uuid(),
    userId: z.string().trim().regex(admsUserIdPattern),
  }).safeParse({ deviceId: form.get("deviceId"), userId: form.get("userId") });
  if (!parsed.success) return { status: "error", message: "กรอก User ID เป็นตัวเลข 1–9 หลัก" };
  const { deviceId, userId } = parsed.data;
  try {
    const device = await prisma.scannerDevice.findFirst({
      where: { ...registeredAdmsDevices(), id: deviceId }, select: { id: true },
    });
    if (!device) return { status: "error", message: "ไม่พบเครื่อง ZKTeco ที่เลือก" };
    const codes = await findStudentCodesByUserId([userId]);
    const code = codes.get(userId);
    if (code === null) return { status: "ambiguous", userId };
    if (!code) return { status: "missing", userId };

    const student = await prisma.student.findFirst({
      where: { studentCode: code, isDeleted: false },
      select: { studentCode: true, prefix: true, firstName: true, lastName: true },
    });
    if (!student) return { status: "missing", userId };
    const studentName = [student.prefix, student.firstName, student.lastName].filter(Boolean).join(" ");
    return { status: "matched", userId, studentCode: student.studentCode, studentName };
  } catch (error) {
    console.error("[checkAdmsUserIdAction] Could not look up the user ID", error);
    return { status: "error", message: "ตรวจการจับคู่ไม่ได้ กรุณาลองใหม่อีกครั้ง" };
  }
}

export async function manageAdmsDevice(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireRoles(["ADMIN"]);
    const operation = form.get("operation");
    const rawId = form.get("id");
    const id = rawId ? z.uuid().safeParse(rawId).data : undefined;
    if (rawId && !id) return { ok: false, message: "ไม่พบเครื่องสแกนที่เลือก" };

    let result: ActionResult;
    if (operation === "save") {
      const input = admsDeviceSchema.safeParse(Object.fromEntries(form));
      if (!input.success) return { ok: false, message: "ตรวจชื่อเครื่อง สถานที่ เลข Serial และบัญชีจุดสแกน" };
      result = await saveAdmsDevice(input.data, actor.id, id);
    } else if (id && (operation === "enable" || operation === "disable")) {
      result = await setAdmsDeviceEnabled(id, operation === "enable", actor.id);
    } else {
      return { ok: false, message: "ไม่พบคำสั่งจัดการเครื่องสแกน" };
    }
    if (result.ok) {
      revalidatePath("/dashboard/kiosk");
      revalidatePath("/scanner-devices");
    }
    return result;
  });
}

export async function retryFailedAdmsQueueAction(deviceId: string) {
  const admin = await requireRoles(["ADMIN"]);
  if (!z.uuid().safeParse(deviceId).success) return { ok: false, message: "ไม่พบเครื่อง ZKTeco ที่เลือก" };
  const retried = await prisma.$transaction(async (tx) => {
    const device = await tx.scannerDevice.findFirst({ where: { ...registeredAdmsDevices(), id: deviceId }, select: { id: true } });
    if (!device) return 0;
    const result = await tx.scannerAdmsQueueItem.updateMany({
      where: { deviceId, status: "FAILED" },
      data: { status: "PENDING", attempts: 0, lastError: null, nextAttemptAt: new Date(), lockedAt: null, processedAt: null },
    });
    if (result.count) await tx.auditLog.create({
      data: { actorId: admin.id, action: "scanner.adms.queue.retry", targetType: "scanner-device", targetId: deviceId, detail: `retried ${result.count} failed batches` },
    });
    return result.count;
  });
  revalidatePath("/dashboard/kiosk");
  return { ok: retried > 0, message: retried > 0 ? `นำข้อมูล ${retried} ชุดกลับเข้าคิวแล้ว` : "ไม่มีชุดข้อมูลที่ต้องลองใหม่" };
}

export async function startAdmsVerificationAction(deviceId: string, code: string) {
  const admin = await requireRoles(["ADMIN"]);
  if (!z.uuid().safeParse(deviceId).success || typeof code !== "string" || code.length > 20) {
    return { ok: false as const, message: "ตรวจเครื่องและรหัสนักเรียนก่อนเริ่มทดสอบ" };
  }
  return startScannerVerification(deviceId, code.trim(), admin.id);
}

export async function readAdmsVerificationAction(deviceId: string) {
  await requireRoles(["ADMIN"]);
  return z.uuid().safeParse(deviceId).success ? readScannerVerification(deviceId) : null;
}

export async function stopAdmsVerificationAction(deviceId: string, sessionId: string) {
  await requireRoles(["ADMIN"]);
  if (!z.uuid().safeParse(deviceId).success || !z.string().min(1).max(100).safeParse(sessionId).success) return null;
  return stopScannerVerification(deviceId, sessionId);
}

export async function saveAdmsInventoryAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await requireRoles(["ADMIN"]);
    const deviceId = z.uuid().safeParse(form.get("deviceId")).data;
    const text = form.get("userIds");
    const ids = typeof text === "string" ? parseScannerUserIds(text) : null;
    if (!deviceId || !ids) return { ok: false, message: "กรอกเฉพาะ User ID ที่เป็นตัวเลข 1–9 หลัก แยกคนละบรรทัด" };
    const saved = await prisma.$transaction(async (tx) => {
      const change = await tx.scannerDevice.updateMany({
        where: { ...registeredAdmsDevices(), id: deviceId },
        data: { verificationUserIds: ids, verificationInventoryAt: new Date() },
      });
      if (!change.count) return false;
      await tx.auditLog.create({ data: { actorId: admin.id, action: "scanner.verification.inventory", targetType: "scanner-device", targetId: deviceId } });
      return true;
    });
    if (!saved) return { ok: false, message: "ไม่พบเครื่อง ZKTeco ที่เลือก" };
    revalidatePath("/dashboard/kiosk");
    return { ok: true, message: `บันทึกรายการ User ID ของเครื่องนี้แล้ว ${ids.length} รหัส` };
  });
}
