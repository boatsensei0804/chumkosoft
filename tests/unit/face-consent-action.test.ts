import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireRoles: vi.fn(),
  setFaceConsent: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/dal", () => ({ requireRoles: mocks.requireRoles }));
vi.mock("@/lib/action-error", () => ({ runAction: (action: () => unknown) => action() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/features/faces/services/face-service", () => ({ setFaceConsent: mocks.setFaceConsent }));

import { setFaceConsentAction } from "@/features/faces/actions";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireRoles.mockResolvedValue({ id: "admin" });
  mocks.setFaceConsent.mockResolvedValue({ ok: true });
});

describe("student face consent", () => {
  it("requires an administrator before modifying consent", async () => {
    mocks.requireRoles.mockRejectedValue(new Error("Forbidden"));

    await expect(setFaceConsentAction("student-1", true)).rejects.toThrow("Forbidden");

    expect(mocks.requireRoles).toHaveBeenCalledWith(["ADMIN"]);
    expect(mocks.setFaceConsent).not.toHaveBeenCalled();
  });

  it("rejects an invalid consent value from the client", async () => {
    const result = await setFaceConsentAction("student-1", "false" as unknown as boolean);

    expect(result.ok).toBe(false);
    expect(mocks.setFaceConsent).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it.each([true, false])("refreshes student detail and the legacy faces page for consent %s", async (consent) => {
    expect((await setFaceConsentAction("student-1", consent)).ok).toBe(true);

    expect(mocks.setFaceConsent).toHaveBeenCalledWith("student-1", consent, "admin");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/dashboard/students/student-1");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/dashboard/faces");
  });
});
