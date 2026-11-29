import "server-only";

import prisma from "@/lib/prisma";
import { registeredAdmsDevices } from "./zkteco-devices";

export async function getVerificationCoverage(deviceId?: string) {
  const devices = await prisma.scannerDevice.findMany({
    where: registeredAdmsDevices(), select: { id: true, name: true, verificationUserIds: true, verificationInventoryAt: true }, orderBy: { name: "asc" },
  });
  const selected = devices.find((device) => device.id === deviceId);
  const includedDevices = selected ? [selected] : devices;
  const snapshots = includedDevices.filter((device) => device.verificationInventoryAt && Array.isArray(device.verificationUserIds));
  const inventoryIds = new Set(snapshots.flatMap((device) => Array.isArray(device.verificationUserIds) ? device.verificationUserIds : []));
  const fullInventory = includedDevices.length > 0 && snapshots.length === includedDevices.length;
  const deviceIds = includedDevices.map((device) => device.id);
  const publicDevices = devices.map(({ id, name, verificationInventoryAt }) => ({ id, name, inventoryAt: verificationInventoryAt }));
  const selectedDevice = publicDevices.find((device) => device.id === selected?.id);
  const term = await prisma.term.findFirst({
    where: { isActive: true, isDeleted: false, academicYear: { isActive: true, isDeleted: false } }, select: { id: true },
  });
  if (!term) return { devices: publicDevices, selected: selectedDevice, rooms: [] };
  const enrollments = await prisma.enrollment.findMany({
    where: { termId: term.id, isDeleted: false, status: "ACTIVE", student: { isDeleted: false }, classroom: { isDeleted: false } },
    select: { classroom: { select: { id: true, code: true } }, student: { select: { id: true, studentCode: true, firstName: true, lastName: true } } },
    orderBy: [{ classroom: { code: "asc" } }, { student: { studentCode: "asc" } }],
  });
  const studentCodes = new Map(enrollments.map(({ student }) => [student.id, student.studentCode]));
  const tests = await prisma.scannerVerificationSession.findMany({
    where: {
      deviceId: { in: deviceIds }, expectedStudentId: { in: [...studentCodes.keys()] },
      observations: { some: { outcome: "matched" } },
    },
    select: { expectedStudentId: true, expectedCode: true,
      observations: { where: { outcome: "matched" }, select: { method: true }, distinct: ["method"] } },
  });
  const methodsByStudent = new Map<string, Set<string>>();
  for (const test of tests) {
    if (studentCodes.get(test.expectedStudentId) !== test.expectedCode) continue;
    const methods = methodsByStudent.get(test.expectedStudentId) ?? new Set<string>();
    for (const { method } of test.observations) methods.add(method);
    methodsByStudent.set(test.expectedStudentId, methods);
  }
  const rooms = new Map<string, { id: string; code: string; students: { code: string; name: string; face: boolean; fingerprint: boolean; account: "present" | "missing" | "unknown" }[] }>();
  for (const { classroom, student } of enrollments) {
    const room = rooms.get(classroom.id) ?? { ...classroom, students: [] };
    const methods = methodsByStudent.get(student.id);
    room.students.push({ code: student.studentCode, name: `${student.firstName} ${student.lastName}`,
      face: methods?.has("face") ?? false, fingerprint: methods?.has("fingerprint") ?? false,
      account: inventoryIds.has(student.studentCode.replace("-", "")) ? "present" : fullInventory ? "missing" : "unknown" });
    rooms.set(room.id, room);
  }
  return { devices: publicDevices, selected: selectedDevice, rooms: [...rooms.values()] };
}
