import type { Metadata } from "next";
import Link from "next/link";
import PageHeader from "@/features/dashboard/components/page-header";
import AdvisorLineOverview from "@/features/line/components/advisor-line-overview";
import { requireRoles } from "@/lib/dal";
import prisma from "@/lib/prisma";
import { getLineDisplayNames } from "@/features/line/services/line-profiles";

export const metadata: Metadata = { title: "สถานะ LINE ครู · chumkosoft" };
export const dynamic = "force-dynamic";

export default async function TeacherLineStatusPage(): Promise<React.ReactNode> {
  await requireRoles(["ADMIN"]);
  const staff = await prisma.staff.findMany({
    where: { isDeleted: false },
    select: {
      id: true, prefix: true, firstName: true, lastName: true, staffCode: true, type: true,
      lineUserId: true, lineLinkCode: true,
      user: { select: { role: true, isActive: true, isDeleted: true } },
      advisories: {
        where: { classroom: { isDeleted: false, academicYear: { isActive: true, isDeleted: false } } },
        select: { classroom: { select: { code: true } } },
      },
    },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });
  const lineNames = await getLineDisplayNames(staff.flatMap((person) => person.lineUserId ? [person.lineUserId] : []));
  const rows = staff.map((person) => ({
    id: person.id,
    name: `${person.prefix ?? ""}${person.firstName} ${person.lastName}`,
    staffCode: person.staffCode,
    code: person.lineLinkCode,
    lineDisplayName: person.lineUserId ? lineNames.get(person.lineUserId) ?? `บัญชี LINE •••${person.lineUserId.slice(-6)}` : null,
    type: person.type,
    classrooms: person.advisories.map((entry) => entry.classroom.code),
    status: person.lineUserId ? "CONNECTED" as const :
      !person.user || person.user.isDeleted || !person.user.isActive || !["ADMIN", "TEACHER"].includes(person.user.role) ? "NO_ACCOUNT" as const :
      person.lineLinkCode ? "PENDING" as const : "UNLINKED" as const,
  }));
  return <>
    <PageHeader layout="inline" pose="staff" title="สถานะ LINE ครูและบุคลากร" subtitle="ตรวจบัญชีที่เชื่อมแล้วและบัญชีที่ยังต้องส่งรหัส"
      details={[{ label: "เชื่อม LINE แล้ว", value: `${rows.filter((row) => row.status === "CONNECTED").length.toLocaleString("th-TH")} จาก ${rows.length.toLocaleString("th-TH")} คน` }]} actions={<Link href="/dashboard/line" className="rounded-lg border border-line bg-card px-4 py-2 text-sm font-semibold text-brand-ink">กลับหน้า LINE ผู้ปกครอง</Link>} />
    <AdvisorLineOverview rows={rows} />
  </>;
}
