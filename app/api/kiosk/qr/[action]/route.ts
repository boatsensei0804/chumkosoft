import QRCode from "qrcode";
import { z } from "zod";
import { cookies } from "next/headers";
import { isAllowedQrLoginOrigin } from "@/features/auth/services/qr-login-origin";
import { PAIRING_SECONDS, pollScannerPairing, startScannerPairing } from "@/features/faces/services/scanner-pairing";
import { createSession } from "@/lib/session";
import { rateLimit } from "@/lib/rate-limit";
import prisma from "@/lib/prisma";

const cookie = "display_qr_browser";
const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request, context: { params: Promise<{ action: string }> }) {
  if (!isAllowedQrLoginOrigin(request)) return new Response(null, {status: 403});
  const { action } = await context.params;
  const jar = await cookies();
  const query = new URL(request.url).searchParams;
  const options = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/api/kiosk/qr" } as const;
  if (action === "start") {
    const device = z.uuid().nullable().safeParse(query.get("device"));
    if (!device.success) return Response.json({message: "รหัสเครื่องสแกนไม่ถูกต้อง"}, {status: 400, headers});
    const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-real-ip") ?? "unknown";
    if (!(await rateLimit(`display-qr-start:${ip}`, 6, 60)).ok) return Response.json({message: "กรุณารอสักครู่ก่อนสร้าง QR ใหม่"}, {status: 429});
    const pairing = await startScannerPairing("display");
    if (!pairing) return Response.json({message: "สร้าง QR ไม่สำเร็จ กรุณาลองใหม่หรือใช้รหัสผ่าน"}, {status: 503});
    const url = new URL(`/kiosk/confirm/${pairing.userCode}`, request.headers.get("origin")!);
    const qrDataUrl = await QRCode.toDataURL(url.href, { width: 300, margin: 4 });
    jar.set(cookie, [pairing.deviceCode, pairing.userCode, device.data ?? ""].join("."), {...options, maxAge: PAIRING_SECONDS});
    return Response.json({ok: true, code: pairing.userCode, qrDataUrl, expiresIn: PAIRING_SECONDS}, {headers});
  }
  if (action !== "claim") return new Response(null, {status: 404});
  const [browserCode, displayedCode, rawDevice] = (jar.get(cookie)?.value ?? "").split(".");
  const expired = () => Response.json({message: "QR หมดอายุแล้ว กรุณาสร้างใหม่"}, {status: 410, headers});
  if (displayedCode && displayedCode !== query.get("code")) return expired();
  const claim = await pollScannerPairing(browserCode, "display");
  if (claim.state === "pending") return Response.json({state: "pending"}, {headers});
  if (claim.state !== "approved" || !claim.kioskId) return expired();
  const kiosk = await prisma.user.findFirst({where: {id: claim.kioskId, role: "KIOSK", isActive: true, isDeleted: false}, select: {id: true}});
  if (!kiosk) return Response.json({message: "บัญชีจุดสแกนถูกปิดใช้งาน"}, {status: 403, headers});
  const deviceId = z.uuid().safeParse(rawDevice).data;
  if (deviceId) {
    const device = await prisma.scannerDevice.findFirst({ where: { id: deviceId, removedAt: null, kioskUserId: kiosk.id }, select: { id: true } });
    if (!device) return Response.json({message: "บัญชีนี้เปิดจอของเครื่องที่เลือกไม่ได้ กรุณาสร้าง QR ใหม่"}, {status: 403, headers});
  }
  await createSession(kiosk.id, "KIOSK", true, deviceId);
  jar.set(cookie, "", {...options, maxAge: 0});
  return Response.json({state: "approved", redirectTo: deviceId ? `/scan?device=${deviceId}` : "/scan"}, {headers});
}
