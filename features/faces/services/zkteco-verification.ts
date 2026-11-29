import "server-only";

import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { admsKioskAccount, registeredAdmsDevices } from "./zkteco-devices";
import { admsUserIdPattern, findStudentCodesByUserId } from "./zkteco-user-id";

export type VerificationScan = {
  eventKey: string;
  pin: string;
  capturedAt: string;
  verification: string;
};

const sessionSelect = {
  id: true, deviceId: true, expectedCode: true, expectedName: true, startedAt: true, endsAt: true,
  observations: {
    orderBy: [{ capturedAt: "desc" }, { eventKey: "desc" }], take: 12,
    select: { capturedAt: true, userId: true, method: true, outcome: true, matchedCode: true },
  },
} satisfies Prisma.ScannerVerificationSessionSelect;

export type VerificationSessionView = Prisma.ScannerVerificationSessionGetPayload<{ select: typeof sessionSelect }>;

function lockDevice(tx: Prisma.TransactionClient, deviceId: string) {
  return tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`zkteco-verification:${deviceId}`}, 0))`;
}

export async function startScannerVerification(deviceId: string, code: string, adminId: string) {
  if (!admsUserIdPattern.test(code.replace("-", ""))) return { ok: false as const, message: "กรอกรหัสนักเรียนที่อยู่ในทะเบียน" };
  return prisma.$transaction(async (tx) => {
    await lockDevice(tx, deviceId);
    const now = new Date();
    const [device, student, active] = await Promise.all([
      tx.scannerDevice.findFirst({
        where: { ...registeredAdmsDevices(), id: deviceId, admsEnabled: true, kioskUser: admsKioskAccount },
        select: { id: true },
      }),
      tx.student.findFirst({
        where: { studentCode: code, isDeleted: false, enrollments: { some: {
          isDeleted: false, status: "ACTIVE", term: { isDeleted: false, isActive: true, academicYear: { isDeleted: false, isActive: true } },
        } } },
        select: { id: true, firstName: true, lastName: true, studentCode: true },
      }),
      tx.scannerVerificationSession.findFirst({ where: { deviceId, endsAt: { gt: now } }, select: sessionSelect }),
    ]);
    if (!device) return { ok: false as const, message: "เครื่องนี้ยังไม่พร้อมรับผลทดสอบ" };
    if (active) return { ok: true as const, session: active };
    if (!student) return { ok: false as const, message: "ไม่พบรหัสนักเรียนในทะเบียนของภาคเรียนปัจจุบัน" };
    const session = await tx.scannerVerificationSession.create({
      data: {
        deviceId, expectedStudentId: student.id, expectedCode: student.studentCode,
        expectedName: `${student.firstName} ${student.lastName}`, startedById: adminId,
        startedAt: now,
        endsAt: new Date(now.getTime() + 120_000),
      },
      select: sessionSelect,
    });
    return { ok: true as const, session };
  });
}

export function readScannerVerification(deviceId: string) {
  return prisma.scannerVerificationSession.findFirst({
    where: { deviceId }, orderBy: [{ startedAt: "desc" }, { id: "desc" }], select: sessionSelect,
  });
}

export async function stopScannerVerification(deviceId: string, sessionId: string) {
  await prisma.$transaction(async (tx) => {
    await lockDevice(tx, deviceId);
    const now = new Date();
    await tx.scannerVerificationSession.updateMany({
      where: { deviceId, id: sessionId, endsAt: { gt: now } }, data: { endsAt: now },
    });
  });
  return readScannerVerification(deviceId);
}

export async function recordVerificationScans(deviceId: string, scans: VerificationScan[], receivedAt = new Date()): Promise<Set<string>> {
  if (!scans.length) return new Set();
  const stamped = scans.map((scan) => ({ ...scan, time: new Date(scan.capturedAt) }));
  const minimum = new Date(Math.min(...stamped.map((scan) => scan.time.getTime())));
  const maximum = new Date(Math.max(...stamped.map((scan) => scan.time.getTime())));

  return prisma.$transaction(async (tx) => {
    await lockDevice(tx, deviceId);
    const [windows, recorded] = await Promise.all([
      tx.scannerVerificationSession.findMany({
        where: { deviceId, OR: [
          { startedAt: { lte: maximum }, endsAt: { gt: minimum } },
          { startedAt: { lte: receivedAt }, endsAt: { gt: receivedAt } },
        ] },
        select: { id: true, expectedCode: true, startedAt: true, endsAt: true },
      }),
      tx.scannerVerificationObservation.findMany({
        where: { session: { deviceId }, eventKey: { in: [...new Set(scans.map((scan) => scan.eventKey))] } },
        select: { eventKey: true },
      }),
    ]);
    const handled = new Set(recorded.map(({ eventKey }) => eventKey));
    const active = windows.find(({ startedAt, endsAt }) => receivedAt >= startedAt && receivedAt < endsAt);
    const inputs = stamped.flatMap((scan) => {
      if (handled.has(scan.eventKey)) return [];
      // An operator reserves this machine during the round. Receipt time also
      // protects the test when the device clock is behind or ahead.
      const window = windows.find(({ startedAt, endsAt }) => scan.time >= startedAt && scan.time < endsAt) ?? active;
      return window ? [{ scan, window }] : [];
    });
    if (!inputs.length) return handled;
    const codes = await findStudentCodesByUserId([...new Set(inputs.map(({ scan }) => scan.pin))], tx);
    await tx.scannerVerificationObservation.createMany({
      skipDuplicates: true,
      data: inputs.map(({ scan, window }) => {
        const method = scan.verification === "15" ? "face" : scan.verification === "1" ? "fingerprint" : "unknown";
        const code = codes.get(scan.pin);
        const outcome = method === "unknown" ? "unsupported" : code === null ? "ambiguous"
          : !code ? "missing" : code === window.expectedCode ? "matched" : "mismatch";
        return { sessionId: window.id, eventKey: scan.eventKey, capturedAt: scan.time, userId: scan.pin, method, outcome, matchedCode: code ?? null };
      }),
    });
    for (const { scan } of inputs) handled.add(scan.eventKey);
    return handled;
  });
}
