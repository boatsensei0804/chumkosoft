import type { Metadata } from "next";
import PageHeader from "@/features/dashboard/components/page-header";
import ClassroomsBrowser from "@/features/classrooms/components/classrooms-browser";
import { listClassrooms, listTeacherOptions } from "@/features/classrooms/services/classroom-service";
import { requireRoles } from "@/lib/dal";

export const metadata: Metadata = {
  title: "ห้องเรียน · chumkosoft",
};

export const dynamic = "force-dynamic";

export default async function ClassroomsPage(): Promise<React.ReactNode> {
  const user = await requireRoles(["ADMIN", "TEACHER"]);
  const canManage = user.role === "ADMIN";
  const [classrooms, teachers] = await Promise.all([listClassrooms(), canManage ? listTeacherOptions() : []]);

  return (
    <div className="min-w-0">
      <PageHeader layout="inline" scene="classrooms"
        title="ห้องเรียน"
        subtitle="ดูครูที่ปรึกษา นักเรียน และรายวิชาของแต่ละห้อง"
        details={[{ label: "ห้องเรียนในทะเบียน", value: `${classrooms.length.toLocaleString("th-TH")} ห้อง` }]}
      />
      <ClassroomsBrowser classrooms={classrooms} teachers={teachers} canManage={canManage} />
    </div>
  );
}
