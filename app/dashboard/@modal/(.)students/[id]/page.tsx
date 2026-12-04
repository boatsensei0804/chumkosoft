import RecordRouteDialog from "@/features/dashboard/components/record-route-dialog";
import StudentDetailPage from "@/app/dashboard/students/[id]/page";

export default function StudentModal({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ section?: string }> }): React.ReactNode {
  return <RecordRouteDialog title="ข้อมูลนักเรียน"><StudentDetailPage params={params} searchParams={searchParams} inDialog /></RecordRouteDialog>;
}
