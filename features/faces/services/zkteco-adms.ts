import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { z } from "zod";
import prisma from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { admsKioskAccount, legacyAdmsDevice } from "@/features/faces/services/zkteco-devices";
import { getAdmsNetworks, normalizeAdmsIp, parseAdmsIpList, readDeviceAdmsIps } from "@/features/faces/services/zkteco-networks";
import type { AdmsUploadResult } from "@/features/faces/zkteco-upload-result";
import { processScannerBatch, scannerBatchSchema } from "@/features/faces/services/scanner-sync";

import { recordVerificationScans, type VerificationScan } from "@/features/faces/services/zkteco-verification";
import { admsUserIdPattern, findStudentCodesByUserId } from "@/features/faces/services/zkteco-user-id";

type AdmsTransport = "gateway" | "tunnel";
const maxBytes = 64 * 1024;
const batchSize = 20;
const maxUploadsPerMinute = 120;
const uploadErrors = {
  invalid_row: "Invalid ATTLOG row",
  invalid_timestamp: "Invalid ATTLOG timestamp",
  ambiguous_pin: "Ambiguous attendance PIN",
  unmapped_pin: "Unmapped attendance PIN",
  attendance_rule: "Attendance record rejected by Chumkosoft",
} as const;
const timestampPattern = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/u;

function reply(body: string, status = 200): Response {
  return new Response(body, {
    status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function authorize(request: Request, transport: AdmsTransport): Promise<Response | { ip: string | null; inherited: string[] | null }> {
  if (transport === "gateway") {
    const secret = process.env.ZKTECO_ADMS_SECRET;
    if (!secret || secret.length < 32) return reply("ADMS not configured", 503);
    const expected = Buffer.from(`Bearer ${secret}`);
    const supplied = Buffer.from(request.headers.get("authorization") ?? "");
    if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return reply("Unauthorized", 401);
    // The authorized gateway supplies the actual peer IP, overwriting client headers.
    return { ip: normalizeAdmsIp(request.headers.get("x-zkteco-scanner-ip") ?? ""), inherited: null };
  }

  const host = process.env.ZKTECO_ADMS_TUNNEL_HOST;
  if (!host || !/^scanner-[0-9a-f]{32}\.internal$/u.test(host)) {
    return reply("ADMS Tunnel not configured", 503);
  }

  // The dedicated Tunnel route overwrites Host before forwarding to the private origin.
  const expected = Buffer.from(host);
  const supplied = Buffer.from(request.headers.get("host") ?? "");
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return reply("Forbidden ingress", 403);
  const ip = normalizeAdmsIp(request.headers.get("cf-connecting-ip") ?? "");
  if (!ip) return reply("School network not allowed", 403);

  try {
    const { allowedIps, revision } = await getAdmsNetworks();
    const addresses = revision === 0 ? parseAdmsIpList(allowedIps.join(",")) : allowedIps;
    return { ip, inherited: addresses && (revision > 0 || addresses.length) ? addresses : null };
  } catch {
    return reply("ADMS network settings unavailable", 503);
  }
}

async function configuredDevice(request: Request, params: URLSearchParams, transport: AdmsTransport) {
  const ingress = await authorize(request, transport);
  if (ingress instanceof Response) return ingress;
  const serial = params.get("SN");
  if (!serial || !/^[a-z0-9-]{1,64}$/iu.test(serial)) return reply("Unknown device", 403);

  const normalizedSerial = serial.toUpperCase();
  const legacy = legacyAdmsDevice();
  const device = await prisma.scannerDevice.findFirst({
    where: {
      OR: [
        { admsSerial: normalizedSerial },
        ...(legacy?.serial === normalizedSerial ? [{ id: legacy.id, admsSerial: null }] : []),
      ],
      removedAt: null, kioskUser: admsKioskAccount,
    },
    select: { id: true, admsEnabled: true, admsAllowedIps: true },
  });
  const deviceIps = readDeviceAdmsIps(device?.admsAllowedIps);
  const addresses = deviceIps ?? ingress.inherited;
  if (addresses && (!ingress.ip || !addresses.includes(ingress.ip))) return reply("School network not allowed", 403);
  if (transport === "tunnel" && !addresses) return reply("ADMS Tunnel not configured", 503);
  return device?.admsEnabled ? { id: device.id, serial } : reply("Unknown or disabled device", 403);
}

function logEventId(deviceId: string, pin: string, capturedAt: string, isExit: boolean): string {
  // Preserve existing check-in IDs for records replayed after an upgrade.
  const fields = ["zkteco-adms", deviceId, pin, capturedAt];
  if (isExit) fields.push("out");
  const bytes = createHash("sha256").update(JSON.stringify(fields)).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function readAttendanceBody(request: Request): Promise<string | Response> {
  const reader = request.body?.getReader();
  if (!reader) return reply("Missing attendance body", 400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return reply("Attendance payload too large", 413);
      }
      chunks.push(value);
    }
    return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
  } catch {
    return reply("Invalid attendance body", 400);
  } finally {
    reader.releaseLock();
  }
}

export async function readAdms(request: Request, command: string, transport: AdmsTransport): Promise<Response> {
  if (command !== "cdata" && command !== "getrequest") return reply("Unknown ADMS command", 404);
  const query = new URL(request.url).searchParams;
  const device = await configuredDevice(request, query, transport);
  if (device instanceof Response) return device;
  await prisma.scannerDevice.updateMany({
    where: { id: device.id }, data: { admsLastSeenAt: new Date() },
  });
  if (command === "getrequest" || query.get("options") !== "all") return reply("OK");

  return reply([
    `GET OPTION FROM: ${device.serial}`,
    "ATTLOGStamp=0", "ErrorDelay=60", "Delay=30", "TransInterval=1",
    "TransFlag=TransData AttLog", "TimeZone=7", "Realtime=1", "",
  ].join("\r\n"));
}

function isAttendanceScan({ status, verification }: { status: string; verification: string }) {
  return (status === "0" || status === "1") && (verification === "15" || verification === "1");
}

export async function receiveAdms(request: Request, command: string, transport: AdmsTransport, queuedDevice?: { id: string; serial: string; receivedAt: Date }): Promise<Response> {
  const receivedAt = queuedDevice?.receivedAt ?? new Date();
  if (command !== "cdata") return reply("Unknown ADMS command", 404);
  const query = new URL(request.url).searchParams;
  const device = queuedDevice ?? await configuredDevice(request, query, transport);
  if (device instanceof Response) return device;
  const table = query.get("table");
  // Devices report their capabilities separately from attendance records.
  if (table === "options") return reply("OK");
  if (table !== "ATTLOG") return reply("Only attendance logs are supported", 415);
  if (!queuedDevice && !(await rateLimit(`zkteco-adms:${device.id}`, maxUploadsPerMinute, 60)).ok) return reply("Too many requests", 429);

  const deviceId = device.id;
  if (!queuedDevice) {
    const body = await readAttendanceBody(request);
    if (body instanceof Response) return body;
    const payloadHash = createHash("sha256").update(body).digest("hex");
    try {
      const existing = await prisma.scannerAdmsQueueItem.findUnique({
        where: { deviceId_payloadHash: { deviceId, payloadHash } },
        select: { status: true },
      });
      if (existing?.status === "FAILED") {
        await prisma.scannerAdmsQueueItem.updateMany({
          where: { deviceId, payloadHash, status: "FAILED" },
          data: { status: "PENDING", attempts: 0, lastError: null, nextAttemptAt: new Date(), lockedAt: null, processedAt: null },
        });
      } else if (!existing) {
        const queued = await prisma.scannerAdmsQueueItem.count({
          where: { deviceId, status: { in: ["PENDING", "PROCESSING"] } },
        });
        if (queued >= 500) return reply("Attendance queue is full", 503);
        await prisma.scannerAdmsQueueItem.createMany({
          data: [{ deviceId, serial: device.serial, payloadHash, payload: body }],
          skipDuplicates: true,
        });
      }
      await prisma.scannerDevice.updateMany({ where: { id: deviceId }, data: { admsLastSeenAt: new Date() } });
    } catch {
      console.error("[ZKTeco ADMS] Could not persist incoming attendance batch", { deviceId });
      return reply("Attendance queue unavailable", 503);
    }
    const rowCount = body.split(/\r?\n/u).filter((line) => line.trim()).length;
    return reply(`OK: ${rowCount}`);
  }

  const diagnosticRows: { pin: string; timestamp: string; status: string; verification: string }[] = [];
  let synced = false;
  async function finishUpload(response: Response, result: AdmsUploadResult): Promise<Response> {
    const now = new Date();
    await prisma.scannerDevice.updateMany({
      where: { id: deviceId },
      data: {
        admsLastSeenAt: now,
        admsLastUploadAt: now,
        admsLastUploadResult: result,
        admsLastRows: diagnosticRows,
        ...(synced && { admsLastSyncAt: now }),
      },
    });
    return response;
  }

  try {
    const body = await readAttendanceBody(request);
    if (body instanceof Response) return await finishUpload(body, { outcome: "invalid_body" });
    const lines = body.split(/\r?\n/u).filter((line) => line.trim());
    if (!lines.length) return await finishUpload(reply("Missing attendance logs", 422), { outcome: "invalid_body" });

    let failure: keyof typeof uploadErrors | undefined;
    let skipped: AdmsUploadResult | undefined;
    const scans: (VerificationScan & { eventId: string; localDate: string; status: string; isExit: boolean })[] = [];
    for (const line of lines) {
      const [rawPin, timestamp, status, verification] = line.split("\t");
      const pin = rawPin.replace(/^PIN=/u, "").trim();
      if (!admsUserIdPattern.test(pin) || !timestampPattern.test(timestamp ?? "") || !/^\d+$/u.test(status ?? "") ||
          !/^\d+$/u.test(verification ?? "")) {
        failure ??= "invalid_row";
        continue;
      }
      if (diagnosticRows.length < 20) diagnosticRows.push({ pin, timestamp, status: status.slice(0, 3), verification: verification.slice(0, 3) });
      const localTime = timestamp.replace(" ", "T");
      const calendar = new Date(`${localTime}Z`);
      if (!Number.isFinite(calendar.getTime()) || calendar.toISOString().slice(0, 19) !== localTime) {
        failure ??= "invalid_timestamp";
        continue;
      }
      const isExit = status === "1";
      const capturedAt = `${localTime}+07:00`;
      const eventId = logEventId(deviceId, pin, capturedAt, isExit);
      const eventKey = JSON.stringify([eventId, status, verification]);
      scans.push({ eventId, eventKey, pin, capturedAt, status, verification, localDate: localTime.slice(0, 10), isExit });
    }

    const attendance = scans.filter(isAttendanceScan);

    // An acknowledged upload keeps its original student even if the User ID
    // was reassigned or the student code was edited before a retry.
    const recorded = attendance.length ? await prisma.scannerSyncEvent.findMany({
      where: {
        deviceId,
        eventId: { in: [...new Set(attendance.map(({ eventId }) => eventId))] },
        result: { in: ["checked_in", "checked_out", "already", "already_in", "already_out"] },
      },
      select: { eventId: true },
    }) : [];
    const recordedIds = new Set(recorded.map(({ eventId }) => eventId));
    synced = recordedIds.size > 0;

    const tests = await recordVerificationScans(deviceId, scans.filter(({ eventId }) => !recordedIds.has(eventId)), receivedAt);
    const pending = attendance.filter(({ eventId, eventKey }) => !recordedIds.has(eventId) && !tests.has(eventKey));
    for (const { status, verification, eventKey } of scans) {
      if (tests.has(eventKey) || isAttendanceScan({ status, verification })) continue;
      skipped ??= { outcome: "status_or_verification", status: status.length <= 3 ? Number(status) : null,
        verification: verification.length <= 3 ? Number(verification) : null };
    }
    if (tests.size > 0 && !pending.length && !synced && !failure && !skipped) {
      await prisma.scannerDevice.updateMany({ where: { id: deviceId }, data: { admsLastSeenAt: new Date() } });
      return reply(`OK: ${lines.length}`);
    }
    const studentCodesByPin = await findStudentCodesByUserId([...new Set(pending.map(({ pin }) => pin))]);
    const events: z.infer<typeof scannerBatchSchema>["events"] = [];
    for (const { eventId, pin, capturedAt, localDate, isExit } of pending) {
      const studentCode = studentCodesByPin.get(pin);
      if (!studentCode) {
        failure ??= studentCode === null ? "ambiguous_pin" : "unmapped_pin";
        continue;
      }
      events.push({ eventId, studentCode, capturedAt, localDate, ...(isExit && { direction: "out" }) });
    }
    for (let offset = 0; offset < events.length; offset += batchSize) {
      const result = await processScannerBatch(deviceId, events.slice(offset, offset + batchSize));
      if (result.accepted.length) synced = true;
      if (result.rejected.length) failure ??= "attendance_rule";
    }
    if (failure) {
      // ATTLOG rows remain on the device until acknowledged. Record the issue
      // for administrators, then acknowledge this batch so one stale PIN cannot
      // block every later attendance record from the scanner.
      return await finishUpload(reply(`OK: ${lines.length}`), { outcome: failure });
    }
    const result: AdmsUploadResult = synced ? { outcome: "synced" } : (skipped ?? { outcome: "invalid_body" });
    return await finishUpload(reply(`OK: ${lines.length}`), result);
  } catch (error) {
    console.error("[ZKTeco ADMS] Attendance upload failed", {
      deviceId,
      rows: diagnosticRows.length,
      errorName: error instanceof Error ? error.name : "UnknownError",
      errorCode: typeof error === "object" && error !== null && "code" in error && typeof error.code === "string" ? error.code : undefined,
    });
    const response = reply("Attendance service unavailable", 503);
    return finishUpload(response, { outcome: "unavailable" }).catch(() => response);
  }
}

export async function drainScannerAdmsQueue(limit = 10): Promise<{ processed: number; pending: number; failed: number }> {
  const jobs = await prisma.$transaction((tx) => tx.$queryRaw<Array<{
    id: string; deviceId: string; serial: string; payload: string; attempts: number; receivedAt: Date;
  }>>(Prisma.sql`
    WITH picked AS (
      SELECT "id"
      FROM "ScannerAdmsQueueItem"
      WHERE ("status" = 'PENDING' AND "nextAttemptAt" <= NOW())
         OR ("status" = 'PROCESSING' AND "lockedAt" < NOW() - INTERVAL '5 minutes')
      ORDER BY "receivedAt", "id"
      FOR UPDATE SKIP LOCKED
      LIMIT ${Math.max(1, Math.min(50, Math.floor(limit)))}
    )
    UPDATE "ScannerAdmsQueueItem" AS job
    SET "status" = 'PROCESSING', "attempts" = job."attempts" + 1, "lockedAt" = NOW()
    FROM picked
    WHERE job."id" = picked."id"
    RETURNING job."id", job."deviceId", job."serial", job."payload", job."attempts", job."receivedAt"
  `));

  let processed = 0;
  let failed = 0;
  for (const job of jobs) {
    try {
      const response = await receiveAdms(
        new Request(`http://scanner.local/iclock/cdata?SN=${encodeURIComponent(job.serial)}&table=ATTLOG`, {
          method: "POST",
          headers: { "Content-Type": "text/plain" },
          body: job.payload,
        }),
        "cdata",
        "gateway",
        { id: job.deviceId, serial: job.serial, receivedAt: job.receivedAt },
      );
      if (response.status >= 500) throw new Error(`HTTP_${response.status}`);
      await prisma.scannerAdmsQueueItem.update({
        where: { id: job.id },
        data: { status: "DONE", processedAt: new Date(), lockedAt: null, lastError: null },
      });
      processed += 1;
    } catch (error) {
      const code = error instanceof Error ? error.message.slice(0, 80) : "UNKNOWN_ERROR";
      const isFailed = job.attempts >= 5;
      const retryDelaySeconds = [2, 10, 30, 60][Math.min(job.attempts - 1, 3)];
      await prisma.scannerAdmsQueueItem.update({
        where: { id: job.id },
        data: { status: isFailed ? "FAILED" : "PENDING", nextAttemptAt: new Date(Date.now() + retryDelaySeconds * 1000), lockedAt: null, lastError: code },
      });
      console.error("[ZKTeco ADMS] Queued batch processing failed", {
        deviceId: job.deviceId, attempt: job.attempts, errorCode: code,
      });
      if (isFailed) failed += 1;
    }
  }

  const pending = processed > 0
    ? await prisma.scannerAdmsQueueItem.count({ where: { status: { in: ["PENDING", "PROCESSING"] } } })
    : 0;
  if (processed > 0) {
    await prisma.scannerAdmsQueueItem.deleteMany({
      where: { status: "DONE", processedAt: { lt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } },
    });
  }
  return { processed, pending, failed };
}
