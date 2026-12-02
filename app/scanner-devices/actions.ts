"use server";

import sharp from "sharp";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireRoles } from "@/lib/dal";
import { createSession } from "@/lib/session";
import type { ActionResult } from "@/types/form";
import { scanSettingSchema } from "@/features/kiosk/schemas/kiosk-schema";
import { upsertScanSetting } from "@/features/kiosk/repositories/kiosk-repository";

const deviceSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(80),
  showStudentName: z.literal("on").optional().transform(Boolean),
  showScanTime: z.literal("on").optional().transform(Boolean),
  showScanHistory: z.literal("on").optional().transform(Boolean),
  cameraIndex: z.coerce.number().int().min(0).max(9),
  detectionIntervalSeconds: z.coerce.number().refine((v) => [0.5, 0.85, 1.5].includes(v)),
  repeatCooldownSeconds: z.coerce.number().int().refine((v) => [10, 30, 60].includes(v)),
  displayScheduleEnabled: z.enum(["true", "false"]).transform((value) => value === "true"),
  slideSeconds: z.coerce.number().int().min(2).max(300).optional(),
  displayOnTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  displayOffTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
}).refine((value) => value.displayOnTime !== value.displayOffTime, {
  message: "เวลาเปิดจอและพักจอต้องไม่เท่ากัน",
});

export async function saveScannerDevice(formData: FormData): Promise<void> {
  const user = await requireRoles(["ADMIN", "KIOSK"]);
  const parsed = deviceSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) throw new Error("การตั้งค่าเครื่องสแกนไม่ถูกต้อง");
  const { id, ...data } = parsed.data;
  const files = formData.getAll("slides").filter((file): file is File => file instanceof File && file.size > 0);
  if (files.length > 8 || files.reduce((sum, file) => sum + file.size, 0) > 3_000_000) throw new Error("เลือกได้สูงสุด 8 รูป รวมไม่เกิน 3 MB");
  const removeIds = z.array(z.uuid()).max(8).parse(formData.getAll("removeSlide"));
  const images: Uint8Array<ArrayBuffer>[] = [];
  for (const file of files) {
    const image = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 24_000_000 });
    if (!["png", "jpeg", "webp"].includes((await image.metadata()).format ?? "")) throw new Error("รองรับ JPG, PNG และ WebP");
    images.push(new Uint8Array(await image.rotate().resize({ width: 1920, height: 1080, fit: "inside", withoutEnlargement: true }).webp().toBuffer()));
  }
  await prisma.$transaction(async tx => {
    const result = await tx.scannerDevice.updateMany({
      where: { removedAt: null, id, ...(user.role === "KIOSK" ? { kioskUserId: user.id } : {}) }, data,
    });
    if (!result.count) throw new Error("ไม่พบเครื่องสแกนที่คุณดูแล");
    if (formData.get("clearSlides") === "on") {
      await tx.scannerSlide.deleteMany({ where: { deviceId: id } });
    } else if (removeIds.length) {
      await tx.scannerSlide.deleteMany({ where: { deviceId: id, id: { in: removeIds } } });
    }
    if (images.length) {
      const existing = await tx.scannerSlide.aggregate({ where: { deviceId: id }, _count: true, _max: { position: true } });
      if (existing._count + images.length > 8) throw new Error("เก็บภาพพักจอได้สูงสุด 8 ภาพต่อเครื่อง");
      const firstPosition = (existing._max.position ?? -1) + 1;
      await tx.scannerSlide.createMany({
        data: images.map((image, index) => ({ deviceId: id, position: firstPosition + index, image })),
      });
    }
  });
  revalidatePath("/scanner-devices");
  revalidatePath("/dashboard/kiosk");
}

export async function saveScannerTime(formData: FormData): Promise<void> {
  await requireRoles(["ADMIN"]);
  const parsed = scanSettingSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) throw new Error("เวลาเริ่มสแกนหรือเวลาสายไม่ถูกต้อง");
  await upsertScanSetting(parsed.data);
  revalidatePath("/scanner-devices");
  revalidatePath("/dashboard/kiosk");
}

export async function setScannerDisplayOverride(formData: FormData): Promise<void> {
  const user = await requireRoles(["ADMIN", "KIOSK"]);
  const parsed = z.object({
    deviceId: z.string().uuid(),
    mode: z.enum(["AUTO", "ON", "OFF", "REPORT"]),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) throw new Error("คำสั่งควบคุมหน้าจอไม่ถูกต้อง");
  const result = await prisma.scannerDevice.updateMany({
    where: { removedAt: null, id: parsed.data.deviceId, ...(user.role === "KIOSK" ? { kioskUserId: user.id } : {}) },
    data: { displayOverride: parsed.data.mode },
  });
  if (!result.count) throw new Error("ไม่พบเครื่องสแกนที่คุณดูแล");
  revalidatePath("/scanner-devices");
  revalidatePath("/dashboard/kiosk");
}

export async function openScannerDisplay(formData: FormData): Promise<ActionResult> {
  const user = await requireRoles(["ADMIN", "KIOSK"]);
  const from = user.role === "KIOSK" ? "kiosk" : formData.get("from") === "points" ? "points" : "devices";
  const origin = from === "kiosk" ? "/scanner-devices" : from === "points" ? "/dashboard/kiosk" : "/dashboard/kiosk?view=devices";
  const id = z.uuid().safeParse(formData.get("deviceId")).data;
  if (!id) redirect(origin);
  let found = false;
  try {
    const device = await prisma.scannerDevice.findFirst({
      where: {
        id, removedAt: null, kioskUser: { role: "KIOSK", isActive: true, isDeleted: false },
        ...(user.role === "KIOSK" && { kioskUserId: user.id }),
      },
      select: { id: true, kioskUserId: true },
    });
    if (device) {
      await createSession(device.kioskUserId, "KIOSK", true, device.id);
      found = true;
    }
  } catch (error) {
    console.error("Could not open scanner display", { deviceId: id, error });
    return { ok: false, message: "เปิดจอไม่ได้ในขณะนี้ กรุณาลองอีกครั้ง หรือใช้ลิงก์เข้าสู่จอนี้" };
  }
  if (!found) redirect(origin);
  redirect(`/scan?${new URLSearchParams({ device: id, from })}`);
}

export async function openScannerDisplayAction(_previous: ActionResult, formData: FormData): Promise<ActionResult> {
  return openScannerDisplay(formData);
}

export async function removeScannerDevice(form: FormData) {
  const actor = await requireRoles(["ADMIN"]);
  const id = z.uuid().parse(form.get("id"));
  if (form.get("confirm") !== "on") throw new Error("กรุณายืนยันการลบเครื่อง");
  await prisma.$transaction(async tx => {
    const removed = await tx.scannerDevice.updateMany({ where: { id, removedAt: null }, data: { removedAt: new Date() } });
    if (removed.count) await tx.auditLog.create({ data: { actorId: actor.id, action: "scanner.remove", targetType: "scanner-device", targetId: id } });
  });
  revalidatePath("/scanner-devices");
  revalidatePath("/dashboard/kiosk");
}
