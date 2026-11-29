import { beforeEach, describe, expect, it, vi } from "vitest";
import { recordVerificationScans, startScannerVerification } from "@/features/faces/services/zkteco-verification";
import { getVerificationCoverage } from "@/features/faces/services/zkteco-verification-coverage";
import { parseScannerUserIds } from "@/features/faces/zkteco-inventory";

const db = vi.hoisted(() => ({
  $executeRaw: vi.fn(),
  scannerDevice: { findFirst: vi.fn(), findMany: vi.fn() },
  scannerVerificationSession: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
  scannerVerificationObservation: { findMany: vi.fn(), createMany: vi.fn() },
  student: { findFirst: vi.fn(), findMany: vi.fn() },
  enrollment: { findMany: vi.fn() },
  term: { findFirst: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ default: { ...db, $transaction: (work: (tx: typeof db) => unknown) => work(db) } }));

const startedAt = new Date("2026-11-29T08:00:00Z");
const endsAt = new Date("2026-11-29T08:02:00Z");
const round = { id: "round", startedAt, endsAt, expectedCode: "006902" };
const during = new Date("2026-11-29T08:00:30Z");
const after = new Date("2026-11-29T08:04:30Z");

const scan = (eventKey: string, verification: string, capturedAt = "2026-11-29T08:00:20Z", pin = "006902") =>
  ({ eventKey, verification, capturedAt, pin });

beforeEach(() => {
  vi.resetAllMocks();
  db.scannerVerificationSession.findMany.mockResolvedValue([round]);
  db.scannerVerificationObservation.findMany.mockResolvedValue([]);
  db.student.findMany.mockResolvedValue([{ studentCode: "006902" }, { studentCode: "12345" }]);
});

describe("on-device verification", () => {
  it("stores face, fingerprint and mismatches as separate test observations", async () => {
    const consumed = await recordVerificationScans("device", [scan("face", "15"), scan("finger", "1"), scan("wrong", "1", undefined, "12345")], during);
    expect(consumed).toEqual(new Set(["face", "finger", "wrong"]));
    expect(db.scannerVerificationObservation.createMany).toHaveBeenCalledWith({
      skipDuplicates: true,
      data: [
        expect.objectContaining({ sessionId: "round", method: "face", outcome: "matched", userId: "006902" }),
        expect.objectContaining({ sessionId: "round", method: "fingerprint", outcome: "matched", userId: "006902" }),
        expect.objectContaining({ sessionId: "round", method: "fingerprint", outcome: "mismatch", matchedCode: "12345" }),
      ],
    });
  });

  it("uses receipt time for drifted clocks and still suppresses those test rows when replayed", async () => {
    const drifted = scan("drift", "15", "2026-11-29T07:42:00Z");
    await expect(recordVerificationScans("device", [drifted], during)).resolves.toEqual(new Set(["drift"]));
    db.scannerVerificationSession.findMany.mockResolvedValue([]);
    db.scannerVerificationObservation.findMany.mockResolvedValue([{ eventKey: "drift" }]);
    await expect(recordVerificationScans("device", [drifted], after)).resolves.toEqual(new Set(["drift"]));
    expect(db.scannerVerificationObservation.createMany).toHaveBeenCalledTimes(1);
  });

  it("keeps delayed test captures separate and leaves a normal scan outside the round alone", async () => {
    expect(await recordVerificationScans("device", [scan("late-upload", "15"), scan("normal", "15", after.toISOString())], after))
      .toEqual(new Set(["late-upload"]));
  });

  it("reopens an existing round rather than competing for the same device", async () => {
    db.scannerDevice.findFirst.mockResolvedValue({ id: "device" });
    db.scannerVerificationSession.findFirst.mockResolvedValue(round);
    expect(await startScannerVerification("device", "006902", "admin")).toEqual({ ok: true, session: round });
    expect(db.scannerVerificationSession.create).not.toHaveBeenCalled();
  });

  it("counts verified methods by room and ignores prior verification after a student code change", async () => {
    db.scannerDevice.findMany.mockResolvedValue([
      { id: "device", name: "Front gate", verificationInventoryAt: during, verificationUserIds: ["006902"] },
      { id: "device-second", name: "Side gate", verificationInventoryAt: null, verificationUserIds: null },
    ]);
    db.term.findFirst.mockResolvedValue({ id: "term" });
    db.enrollment.findMany.mockResolvedValue([
      { classroom: { id: "r", code: "1/1" }, student: { id: "student", studentCode: "006902", firstName: "One", lastName: "Student" } },
      { classroom: { id: "r", code: "1/1" }, student: { id: "second", studentCode: "010000", firstName: "Two", lastName: "Student" } },
    ]);
    db.scannerVerificationSession.findMany.mockResolvedValue([
      { expectedStudentId: "student", expectedCode: "006902", observations: [{ method: "fingerprint" }] },
      { expectedStudentId: "second", expectedCode: "OLD", observations: [{ method: "face" }] },
    ]);
    const { rooms } = await getVerificationCoverage("device");
    expect(rooms).toMatchObject([{ code: "1/1", students: [
      { code: "006902", face: false, fingerprint: true, account: "present" },
      { code: "010000", face: false, fingerprint: false, account: "missing" },
    ] }]);
    expect(db.scannerVerificationSession.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ deviceId: { in: ["device"] } }) }));
    expect((await getVerificationCoverage()).rooms[0].students[1].account).toBe("unknown");
  });

  it("preserves numeric scanner account IDs exactly and refuses names and template-like input", () => {
    expect(parseScannerUserIds("006902\r\n006903\n006902\n")).toEqual(["006902", "006903"]);
    expect(parseScannerUserIds("006902\nชื่อ นักเรียน")).toBeNull();
    expect(parseScannerUserIds("006902\tFP=abc")).toBeNull();
  });
});
