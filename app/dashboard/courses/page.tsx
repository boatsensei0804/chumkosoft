import Link from "next/link";
import type { Metadata } from "next";
import PageHeader from "@/features/dashboard/components/page-header";
import type { CourseStatus } from "@/features/courses/types";
import CoursesBrowser from "@/features/courses/components/courses-browser";
import { listCoursesPaginated, getCourseStats } from "@/services/course-service";
import { parsePage } from "@/types/pagination";
import { getActiveTermLabel } from "@/services/dashboard-service";
import { requireRoles } from "@/lib/dal";

export const metadata: Metadata = {
  title: "รายวิชา · chumkosoft",
};

export const dynamic = "force-dynamic";

interface CoursesPageProps {
  searchParams: Promise<{ page?: string; q?: string; filter?: string }>;
}

export default async function CoursesPage({ searchParams }: CoursesPageProps): Promise<React.ReactNode> {
  const user = await requireRoles(["ADMIN", "TEACHER"]);
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim() : "";
  const status: CourseStatus = params.filter === "open" || params.filter === "unopened" ? params.filter : "all";
  const [result, stats, termLabel] = await Promise.all([
    listCoursesPaginated({ page: parsePage(params.page), search: query, status }),
    getCourseStats(),
    getActiveTermLabel(),
  ]);

  return (
    <div className="min-w-0">
      <PageHeader layout="inline" scene="courses"
        title="รายวิชา"
        actions={user.role === "ADMIN" && <Link href="/dashboard/classrooms" className="inline-flex min-h-10 items-center rounded-xl border border-line bg-white px-3 text-sm font-semibold text-brand-ink">เปิดสอนรายวิชาให้ห้องเรียน</Link>}
        subtitle="ค้นหารายวิชาในทะเบียนและตรวจข้อมูลหลักสูตร"
        details={[{ label: "ภาคเรียน", value: termLabel }]}
      />
      <CoursesBrowser page={result} query={query} status={status} stats={stats} canManage={user.role === "ADMIN"} />
    </div>
  );
}
