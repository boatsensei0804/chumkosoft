import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/line/attendance/route";

const mocks = vi.hoisted(() => ({
  linkedTeacher: vi.fn(), rooms: vi.fn(), roster: vi.fn(), save: vi.fn(),
}));
vi.mock("@/features/line/services/linked-teacher", () => ({ linkedTeacher: mocks.linkedTeacher }));
vi.mock("@/features/attendance/services/daily-roll-call-service", () => ({
  getDailyRollCallOverview: mocks.rooms,
  getDailyClassRoster: mocks.roster,
  saveDailyRollCall: mocks.save,
}));
vi.mock("@/features/leave/daily-report", () => ({ bangkokToday: () => "2026-12-05" }));

const teacher = { id: "teacher", staffId: "staff" };
const token = "a.b.c";
const room = { classroomId: "room", classroomCode: "ม.1/1", total: 30 };
const entries = [
  { studentId: "first", status: "PRESENT", expectedStatus: null },
  { studentId: "second", status: "LATE", expectedStatus: "ABSENT" },
];
const identity = { iss: "https://access.line.me", aud: "1234567890", sub: "U" + "1".repeat(32), exp: 4102444800 };
const verify = vi.fn();
function request(body: object, idToken = token) {
  return new Request("https://school.example/api/line/attendance", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
    body: JSON.stringify(body),
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("LINE_ATTENDANCE_LIFF_ID", "1234567890-demo");
  vi.stubEnv("LINE_LOGIN_CHANNEL_ID", "1234567890");
  vi.stubGlobal("fetch", verify);
  verify.mockImplementation(() => Promise.resolve(Response.json(identity)));
  mocks.linkedTeacher.mockResolvedValue(teacher);
  mocks.rooms.mockResolvedValue([room]);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("uses the LINE-verified identity and only returns the teacher's rooms", async () => {
  const response = await POST(request({ action: "rooms", staffId: "other" }));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({ rooms: [room] });
  expect(mocks.linkedTeacher).toHaveBeenCalledWith(identity.sub);
  expect(mocks.rooms).toHaveBeenCalledWith("2026-12-05", teacher.staffId);
  const [url, options] = verify.mock.calls[0];
  expect(url).toBe("https://api.line.me/oauth2/v2.1/verify");
  expect(options.body.get("client_id")).toBe("1234567890");
  expect(options.body.get("id_token")).toBe(token);
});

it("rejects wrong-audience tokens, unlinked teachers and unassigned rooms", async () => {
  verify.mockResolvedValueOnce(Response.json({ ...identity, aud: "another" }));
  expect((await POST(request({ action: "rooms" }))).status).toBe(401);
  expect(mocks.linkedTeacher).not.toHaveBeenCalled();
  mocks.linkedTeacher.mockResolvedValueOnce(null);
  expect((await POST(request({ action: "rooms" }))).status).toBe(403);
  mocks.roster.mockResolvedValueOnce(null);
  expect((await POST(request({ action: "roster", classroomId: "other" }))).status).toBe(404);
  expect(mocks.roster).toHaveBeenCalledWith("2026-12-05", "other", teacher.staffId);
});

it("saves multiple scoped changes once and rejects old or duplicate entries", async () => {
  mocks.save.mockResolvedValue({ ok: true, message: "บันทึกแล้ว" });
  const body = { action: "save", date: "2026-12-05", classroomId: "room", entries };
  expect((await POST(request({ ...body, date: "2026-12-04" }))).status).toBe(409);
  expect((await POST(request({ ...body, entries: [entries[0], entries[0]] }))).status).toBe(400);
  expect(mocks.save).not.toHaveBeenCalled();
  expect((await POST(request(body))).status).toBe(200);
  expect(mocks.save).toHaveBeenCalledWith(
    teacher.id, body.date, body.classroomId,
    entries.map(({ studentId, status }) => ({ studentId, status })),
    teacher.staffId, undefined, new Map([["first", null], ["second", "ABSENT"]]),
  );
});
