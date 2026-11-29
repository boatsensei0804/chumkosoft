import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/line/announcements/route";

const mocks = vi.hoisted(() => ({ user: vi.fn(), send: vi.fn() }));
vi.mock("@/lib/dal", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/features/line/services/line-announcements", () => ({ createAndSendLineAnnouncement: mocks.send }));

const origin = "https://chumkosoft.com";
function submit(site = origin) {
  const body = new FormData();
  body.set("announcement", JSON.stringify({
    requestKey: "00000000-0000-4000-8000-000000000001", title: "ทดสอบ", body: "ข้อความ",
    expectedRecipients: 1, audience: { mode: "all" }, expectedRecipientFingerprint: "a".repeat(64),
  }));
  body.set("image", new File(["image"], "announcement.jpg", { type: "image/jpeg" }));
  return new Request(origin + "/api/line/announcements", { method: "POST", headers: { origin: site }, body });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.user.mockResolvedValue({ id: "admin", role: "ADMIN" });
  mocks.send.mockResolvedValue({ ok: true, message: "รับแล้ว", id: "announcement" });
});

it("accepts multipart attachments and returns the sending result as JSON", async () => {
  const response = await POST(submit());
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ id: "announcement" });
  expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ kind: "NEWS", expectedRecipients: 1 }), "admin", expect.any(File));
});

it("rejects a cross-origin submission or a non-admin before calling delivery", async () => {
  expect((await POST(submit("https://other.example"))).status).toBe(403);
  mocks.user.mockResolvedValue({ id: "teacher", role: "TEACHER" });
  expect((await POST(submit())).status).toBe(403);
  expect(mocks.send).not.toHaveBeenCalled();
});

it("allows the browser host when Next normalizes a same-origin localhost request URL", async () => {
  const form = await submit().formData();
  const request = new Request("http://localhost:3336/api/line/announcements", {
    method: "POST",
    headers: { origin: "http://127.0.0.1:3336", host: "127.0.0.1:3336", "sec-fetch-site": "same-origin" },
    body: form,
  });
  expect((await POST(request)).status).toBe(200);
});

it("returns a structured response when the server cannot confirm delivery", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    mocks.send.mockRejectedValue(new Error("database offline"));
    const response = await POST(submit());
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ ok: false, message: expect.stringContaining("ยังยืนยันผลการส่งไม่ได้") });
  } finally {
    log.mockRestore();
  }
});

it("caps streamed uploads even without a Content-Length header", async () => {
  const request = new Request(origin + "/api/line/announcements", {
    method: "POST",
    headers: { origin, "content-type": "multipart/form-data; boundary=limit" },
    body: new Uint8Array(4 * 1024 * 1024 + 1),
  });

  expect(request.headers.get("content-length")).toBeNull();
  expect((await POST(request)).status).toBe(413);
  expect(mocks.send).not.toHaveBeenCalled();
});

it("accepts image-only announcements without a title or details and requires an attachment", async () => {
  const form = await submit().formData();
  const payload = JSON.parse(String(form.get("announcement")));
  form.set("announcement", JSON.stringify({ ...payload, title: "", body: "" }));
  const request = () => new Request(origin + "/api/line/announcements", { method: "POST", headers: { origin }, body: form });

  expect((await POST(request())).status).toBe(200);
  expect(mocks.send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ title: "", body: "" }), "admin", expect.any(File));

  form.delete("image");
  expect((await POST(request())).status).toBe(422);
  expect(mocks.send).toHaveBeenCalledTimes(1);
});
