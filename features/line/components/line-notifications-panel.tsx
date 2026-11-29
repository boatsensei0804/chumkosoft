import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import SemanticStatusBadge from "@/components/ui/semantic-status-badge";
import LineDeliveryPanel from "@/features/line/components/line-delivery-panel";
import AdvisorDigestTime from "@/features/settings/components/advisor-digest-time";
import { lineWorkspaceHref } from "@/features/line/workspace-links";
import prisma from "@/lib/prisma";

export default async function LineNotificationsPanel() {
  const kinds = [
    { kind: "TEACHER_DIGEST", label: "สรุปให้ครูที่ปรึกษา" },
    { kind: "ATTENDANCE", label: "แจ้งการเข้าโรงเรียน" },
  ] as const;
  const [digest, deliveries] = await Promise.all([
    prisma.advisorDigestSetting.findUnique({ where: { id: 1 }, select: { sendTime: true, oaAddFriendUrl: true } }),
    Promise.all(kinds.map(async ({ kind, label }) => {
      const where = { kind, status: { in: ["ACCEPTED", "FAILED"] as ("ACCEPTED" | "FAILED")[] } };
      const [latest, failed] = await Promise.all([
        prisma.lineOutboundMessage.findFirst({ where, orderBy: { updatedAt: "desc" }, select: { updatedAt: true, status: true } }),
        prisma.lineOutboundMessage.count({ where: { kind, status: "FAILED" } }),
      ]);
      return { kind, label, latest, failed };
    })),
  ]);
  const timestamp = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });
  const sendTime = digest?.sendTime ?? "09:00";

  return (
    <div className="space-y-4">
      <LineDeliveryPanel canManage={true} />
      <section aria-labelledby="line-schedule-status" className="overflow-hidden rounded-xl border border-line bg-card">
        <h2 id="line-schedule-status" className="border-b border-line bg-surface px-4 py-3 font-bold text-ink-strong">เวลาส่งและผลล่าสุด</h2>
        <ul className="divide-y divide-line">
          {deliveries.map(({ kind, label, latest, failed }) => (
            <li key={kind} className="grid gap-3 px-4 py-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_auto] xl:items-center">
              <div><p className="font-semibold text-ink">{label}</p><p className="mt-1 text-sm text-muted">{kind === "TEACHER_DIGEST" ? `จันทร์–ศุกร์ · ตั้งไว้ ${sendTime} น.` : "หลังบันทึกเข้าโรงเรียน · ถึงบัญชีที่เชื่อมไว้"}</p></div>
              <div>
                <SemanticStatusBadge tone={latest?.status === "ACCEPTED" ? "success" : latest ? "danger" : "neutral"}>
                  {latest?.status === "ACCEPTED" ? "LINE รับคำขอแล้ว" : latest ? "ส่งไม่สำเร็จ" : "ยังไม่มีประวัติ"}
                </SemanticStatusBadge>
                {latest && <p className="mt-1 text-xs text-muted">ผลล่าสุด {timestamp.format(latest.updatedAt)}</p>}
              </div>
              <Button asChild variant="outline" className="min-h-11 w-fit">
                <Link href={`${lineWorkspaceHref("history", { kind, status: failed ? "FAILED" : undefined })}#delivery-history`}>
                  {failed ? `ตรวจที่ส่งไม่สำเร็จ ${failed} รายการ` : "ดูประวัติการส่ง"} <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
            </li>
          ))}
        </ul>
      </section>
      <AdvisorDigestTime initialTime={sendTime} initialFriendUrl={digest?.oaAddFriendUrl ?? ""} />
    </div>
  );
}
