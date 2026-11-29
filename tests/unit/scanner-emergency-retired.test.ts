import { expect, it } from "vitest";
import { POST } from "@/app/api/scanner/emergencies/route";
import { getNavGroups } from "@/features/dashboard/nav";

it("reports the removed endpoint as gone to old scanner clients", async () => {
  const handler: (request: Request) => Response | Promise<Response> = POST;
  const response = await handler(new Request("https://chumkosoft.com/api/scanner/emergencies", { method: "POST" }));
  expect(response.status).toBe(410);
  expect(await response.json()).toMatchObject({ ok: false, message: expect.stringContaining("เลิกใช้") });
});

it.each(["ADMIN", "TEACHER"] as const)("does not offer emergency reporting to %s", (role) => {
  expect(getNavGroups(role).flatMap((group) => group.items)).not.toEqual(expect.arrayContaining([
    expect.objectContaining({ href: "/dashboard/emergencies" }),
  ]));
});
