export async function POST(): Promise<Response> {
  return Response.json(
    { ok: false, message: "ยกเลิกการอัปโหลดรูปใบหน้าผ่านเว็บแล้ว กรุณาลงทะเบียนบนเครื่องสแกน" },
    { status: 410, headers: { "Cache-Control": "no-store" } },
  );
}
