import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/kiosk/qr/[action]/route";

const { jar, approve, createSession, account, machine } = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  approve: vi.fn(),
  createSession: vi.fn(),
  account: vi.fn(),
  machine: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => jar.has(name) ? { value: jar.get(name) } : undefined,
    set: (name: string, value: string) => jar.set(name, value),
  }),
}));
vi.mock("@/features/auth/services/qr-login-origin", () => ({ isAllowedQrLoginOrigin: () => true }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => ({ ok: true }) }));
vi.mock("@/lib/session", () => ({ createSession }));
vi.mock("@/lib/prisma", () => ({ default: {
  user: { findFirst: account },
  scannerDevice: { findFirst: machine },
} }));
vi.mock("@/features/faces/services/scanner-pairing", () => ({
  PAIRING_SECONDS: 300,
  USER_CODE_PATTERN: /^[A-F0-9]{12}$/,
  startScannerPairing: async () => ({ userCode: "AABBCCDDEEFF", deviceCode: "test-browser-token" }),
  pollScannerPairing: approve,
}));

const deviceId = "1fcadb26-361f-4c77-9dde-759cb13d861f";
const kioskId = "kiosk-id";
const call = (action: "start" | "claim", query: string) => POST(
  new Request(`https://school.test/api/kiosk/qr/${action}?${query}`, { method: "POST", headers: { origin: "https://school.test" } }),
  { params: Promise.resolve({ action }) },
);

afterEach(() => {
  jar.clear();
  vi.resetAllMocks();
});

describe("QR login for a specific display", () => {
  it("keeps an earlier browser tab from claiming a challenge started for another display", async () => {
    approve.mockResolvedValue({ state: "approved", kioskId });
    account.mockResolvedValue({ id: kioskId });
    machine.mockResolvedValue({ id: deviceId });
    expect((await call("start", `device=${deviceId}`)).status).toBe(200);

    expect((await call("claim", "code=ABCDEF123456")).status).toBe(410);
    expect(approve).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();

    const response = await call("claim", "code=AABBCCDDEEFF");
    expect(await response.json()).toMatchObject({ state: "approved", redirectTo: `/scan?device=${deviceId}` });
    expect(machine).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: deviceId, removedAt: null, kioskUserId: kioskId },
    }));
    expect(createSession).toHaveBeenCalledWith(kioskId, "KIOSK", true, deviceId);
  });

  it("never issues a display session when the approved account doesn't own the selected machine", async () => {
    approve.mockResolvedValue({ state: "approved", kioskId });
    account.mockResolvedValue({ id: kioskId });
    machine.mockResolvedValue(null);
    expect((await call("start", `device=${deviceId}`)).status).toBe(200);
    expect((await call("claim", "code=AABBCCDDEEFF")).status).toBe(403);
    expect(createSession).not.toHaveBeenCalled();
  });
});
