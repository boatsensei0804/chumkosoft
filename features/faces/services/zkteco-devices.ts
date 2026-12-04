import "server-only";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { hashPassword } from "@/lib/password";
import { kioskCreateSchema } from "@/features/kiosk/schemas/kiosk-schema";
import type { ActionResult } from "@/types/form";
import { ADMS_QUEUE_PAGE_SIZE, admsQueueStatuses, type ScannerQueueFilter } from "../zkteco-queue-view";
import { parseAdmsIpList } from "./zkteco-networks";

export const admsKioskAccount = { role: "KIOSK", isActive: true, isDeleted: false } as const;

export function legacyAdmsDevice() {
  const id = z.uuid().safeParse(process.env.ZKTECO_ADMS_DEVICE_ID);
  const serial = process.env.ZKTECO_ADMS_SERIAL;
  return id.success && serial && /^[a-z0-9-]{1,64}$/iu.test(serial) ? { id: id.data, serial: serial.toUpperCase() } : null;
}

export const admsDeviceSchema = z.object({
  name: z.string().trim().min(1).max(80),
  serial: z.string().trim().regex(/^[a-z0-9-]{1,64}$/iu).transform((s) => s.toUpperCase()),
  location: z.string().trim().min(1).max(100),
  kioskUserId: z.string().min(1).max(100),
  kioskEmail: z.string().max(150).optional(),
  kioskPassword: z.string().max(100).optional(),
  networkMode: z.enum(["inherit", "custom"]).default("inherit"),
  allowedIpsText: z.string().max(8000).optional(),
});
type AdmsDeviceInput = z.infer<typeof admsDeviceSchema>;

export function registeredAdmsDevices(): Prisma.ScannerDeviceWhereInput {
  const legacy = legacyAdmsDevice();
  return { removedAt: null, OR: [{ admsSerial: { not: null } }, ...(legacy ? [{ id: legacy.id, admsSerial: null }] : [])] };
}

export async function listAdmsDevices() {
  const devices = await prisma.scannerDevice.findMany({
    where: registeredAdmsDevices(),
    select: {
      id: true, name: true, admsLocation: true, admsSerial: true, admsEnabled: true,
      admsLastSeenAt: true, admsLastSyncAt: true, admsLastUploadAt: true, admsLastUploadResult: true, admsUploadHistory: true, admsAllowedIps: true,
      kioskUser: { select: { email: true, id: true, isActive: true, isDeleted: true, role: true } },
      syncEvents: {
        where: { result: { in: ["checked_in", "checked_out", "already", "already_in", "already_out"] } },
        select: { eventId: true, studentId: true, capturedAt: true, createdAt: true, result: true },
        take: 20, orderBy: [{ createdAt: "desc" }, { eventId: "desc" }],
      },
    },
    orderBy: { createdAt: "desc" },
  });
  if (!devices.length) return [];

  const queueCounts = await prisma.scannerAdmsQueueItem.groupBy({
    by: ["deviceId", "status"],
    where: { deviceId: { in: devices.map(({ id }) => id) }, status: { in: [...admsQueueStatuses] } },
    _count: { _all: true },
  });
  const countByDevice = new Map<string, Record<string, number>>();
  for (const row of queueCounts) {
    const counts = countByDevice.get(row.deviceId) ?? {};
    counts[row.status] = row._count._all;
    countByDevice.set(row.deviceId, counts);
  }
  return devices.map((device) => ({
    ...device,
    admsQueueCounts: {
      PENDING: countByDevice.get(device.id)?.PENDING ?? 0,
      PROCESSING: countByDevice.get(device.id)?.PROCESSING ?? 0,
      FAILED: countByDevice.get(device.id)?.FAILED ?? 0,
      DONE: countByDevice.get(device.id)?.DONE ?? 0,
    },
  }));
}

export function listAdmsQueuePage(deviceId: string, filter: ScannerQueueFilter, page: number) {
  return prisma.scannerAdmsQueueItem.findMany({
    where: { deviceId, status: filter === "ALL" ? { in: [...admsQueueStatuses] } : filter },
    select: { id: true, status: true, attempts: true, lastError: true, receivedAt: true, processedAt: true, payload: true },
    orderBy: [{ receivedAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * ADMS_QUEUE_PAGE_SIZE,
    take: ADMS_QUEUE_PAGE_SIZE,
  });
}

export async function saveAdmsDevice(input: AdmsDeviceInput, actorId: string, id?: string): Promise<ActionResult> {
  const { name, serial, location, kioskUserId, networkMode, allowedIpsText } = input;
  const allowedIps = networkMode === "custom" ? parseAdmsIpList(allowedIpsText ?? "") : null;
  if (networkMode === "custom" && (!allowedIps || !allowedIps.length)) {
    return { ok: false, message: "กรอก IP ที่ถูกต้องอย่างน้อยหนึ่งรายการ หรือเลือกใช้เครือข่ายเดิมของโรงเรียน" };
  }
  const newAccount = kioskUserId === "create"
    ? kioskCreateSchema.safeParse({ email: input.kioskEmail, password: input.kioskPassword })
    : null;
  if (newAccount && !newAccount.success) {
    return { ok: false, message: newAccount.error.issues[0]?.message ?? "ข้อมูลสำหรับเปิดจอไม่ถูกต้อง" };
  }
  const newPasswordHash = newAccount?.success ? await hashPassword(newAccount.data.password) : null;
  return prisma.$transaction(async (tx) => {
    const existing = await tx.scannerDevice.findUnique({ where: { admsSerial: serial }, select: { id: true, removedAt: true } });
    if (existing && !existing.removedAt && existing.id !== id) return { ok: false, message: "เลข Serial นี้ลงทะเบียนไว้แล้ว" };

    const legacy = legacyAdmsDevice();
    if (id && existing?.id !== id && (legacy?.id !== id || legacy.serial !== serial)) {
      return { ok: false, message: "เลข Serial ของเครื่องที่ลงทะเบียนไว้เปลี่ยนไม่ได้" };
    }
    const target = id ?? (existing?.removedAt ? existing.id : undefined) ?? (legacy?.serial === serial ? legacy.id : undefined);
    if (id && !await tx.scannerDevice.findFirst({ where: { id, removedAt: null }, select: { id: true } })) {
      return { ok: false, message: "ไม่พบเครื่อง ZKTeco ที่เลือก" };
    }
    let accountId = kioskUserId;
    if (newAccount?.success && newPasswordHash) {
      const email = newAccount.data.email.toLowerCase();
      if (await tx.user.findUnique({ where: { email }, select: { id: true } })) {
        return { ok: false, message: "อีเมลนี้ถูกใช้แล้ว กรุณาเลือกบัญชีเดิมหรือกรอกอีเมลอื่น" };
      }
      const kiosk = await tx.user.create({ data: { email, passwordHash: newPasswordHash, role: "KIOSK" }, select: { id: true } });
      accountId = kiosk.id;
    } else if (!await tx.user.findFirst({ where: { id: accountId, ...admsKioskAccount }, select: { id: true } })) {
      return { ok: false, message: "เลือกบัญชีที่เปิดใช้งานสำหรับจอแสดงผล" };
    }
    const values = {
      removedAt: null, ...(existing?.removedAt && { admsEnabled: true }), name, admsSerial: serial,
      admsLocation: location, admsAllowedIps: allowedIps ?? Prisma.DbNull, kioskUserId: accountId,
    };
    const updated = target ? await tx.scannerDevice.updateMany({
      where: { id: target, ...(id && { removedAt: null }), OR: [{ admsSerial: serial }, ...(target === legacy?.id ? [{ admsSerial: null }] : [])] },
      data: values,
    }) : null;
    if (id && !updated?.count) throw new Error("ZKTeco device changed during update");
    const deviceId = updated?.count && target ? target : randomUUID();
    if (!updated?.count) await tx.scannerDevice.create({ data: { id: deviceId, ...values } });
    await tx.auditLog.create({ data: {
      actorId, action: "scanner.adms.save", targetType: "scanner-device", targetId: deviceId,
    } });
    return { ok: true, message: "บันทึกข้อมูลเครื่อง ZKTeco แล้ว" };
  });
}

export async function setAdmsDeviceEnabled(id: string, enabled: boolean, actorId: string): Promise<ActionResult> {
  const legacy = legacyAdmsDevice();
  return prisma.$transaction(async (tx) => {
    const result = await tx.scannerDevice.updateMany({
      where: { id, removedAt: null, OR: [{ admsSerial: { not: null } }, ...(id === legacy?.id ? [{ admsSerial: null }] : [])] },
      data: { admsEnabled: enabled },
    });
    if (!result.count) return { ok: false, message: "ไม่พบเครื่อง ZKTeco ที่เลือก" };
    await tx.auditLog.create({ data: {
      actorId, action: enabled ? "scanner.adms.enable" : "scanner.adms.disable", targetType: "scanner-device", targetId: id,
    } });
    return { ok: true, message: enabled ? "เปิดรับบันทึกจากเครื่องนี้แล้ว" : "หยุดรับบันทึกจากเครื่องนี้แล้ว" };
  });
}
