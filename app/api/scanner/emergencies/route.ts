export function POST(): Response {
  return Response.json({ ok: false, message: "เลิกใช้ระบบแจ้งเหตุฉุกเฉินแล้ว" }, { status: 410 });
}
