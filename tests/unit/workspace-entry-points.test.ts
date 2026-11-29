import { beforeEach, describe, expect, it, vi } from "vitest";
import { getNavGroups } from "@/features/dashboard/nav";
import { openScannerDisplay } from "@/app/scanner-devices/actions";
import LegacyMessagesPage from "@/app/dashboard/line/messages/page";
import LegacyAnnouncementsPage from "@/app/dashboard/line-announcements/page";

const mocks = vi.hoisted(() => ({
  requireRoles: vi.fn(), findDevice: vi.fn(), createSession: vi.fn(),
  redirect: vi.fn((href: string) => { throw new Error(href); }),
}));
vi.mock("@/lib/dal", () => ({ requireRoles: mocks.requireRoles }));
vi.mock("@/lib/prisma", () => ({ default: { scannerDevice: { findFirst: mocks.findDevice } } }));
vi.mock("@/lib/session", () => ({ createSession: mocks.createSession }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/features/kiosk/repositories/kiosk-repository", () => ({ upsertScanSetting: vi.fn() }));

const id = "1fcadb26-361f-4c77-9dde-759cb13d861f";
function selection(from?: string) {
  const form = new FormData();
  form.set("deviceId", id);
  if (from) form.set("from", from);
  return form;
}

beforeEach(() => { vi.clearAllMocks(); });

describe("scanner workspace links", () => {
  it("binds the presentation session to the selected machine and remembers the admin tab", async () => {
    mocks.requireRoles.mockResolvedValue({ id: "admin", role: "ADMIN" });
    mocks.findDevice.mockResolvedValue({ id, kioskUserId: "scanner-account" });
    await expect(openScannerDisplay(selection("points"))).rejects.toThrow(`/scan?device=${id}&from=points`);
    expect(mocks.createSession).toHaveBeenCalledExactlyOnceWith("scanner-account", "KIOSK", true, id);
    await expect(openScannerDisplay(selection())).rejects.toThrow(`/scan?device=${id}&from=devices`);
  });

  it("retains KIOSK ownership and rejects a device outside the account", async () => {
    mocks.requireRoles.mockResolvedValue({ id: "scanner-account", role: "KIOSK" });
    mocks.findDevice.mockResolvedValue(null);
    await expect(openScannerDisplay(selection("points"))).rejects.toThrow("/scanner-devices");
    expect(mocks.findDevice).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id, kioskUserId: "scanner-account" }) }));
    expect(mocks.createSession).not.toHaveBeenCalled();
  });
});

describe("LINE workspace links", () => {
  it("preserves filters in the previous history link and redirects announcements to the workspace", async () => {
    await expect(LegacyMessagesPage({ searchParams: Promise.resolve({ kind: "ATTENDANCE", status: "FAILED", date: "2026-11-26" }) }))
      .rejects.toThrow("/dashboard/line?view=history&kind=ATTENDANCE&status=FAILED&date=2026-11-26#delivery-history");
    expect(() => LegacyAnnouncementsPage()).toThrow("/dashboard/line?view=announcements");
  });

  it("keeps a single LINE workspace entry for admins and the personal LINE entry for teachers", () => {
    expect(getNavGroups("ADMIN").flatMap((group) => group.items).filter((item) => item.href.startsWith("/dashboard/line")).map((item) => item.href))
      .toEqual(["/dashboard/line"]);
    expect(getNavGroups("TEACHER").flatMap((group) => group.items).some((item) => item.href === "/dashboard/my-line")).toBe(true);
  });
});
