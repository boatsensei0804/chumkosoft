import type { Metadata } from "next";
import PageHeader from "@/features/dashboard/components/page-header";
import RoomsBrowser from "@/features/rooms/components/rooms-browser";
import { listRooms } from "@/features/rooms/services/room-service";
import { requireRoles } from "@/lib/dal";

export const metadata: Metadata = {
  title: "ห้องและสถานที่ · chumkosoft",
};

export const dynamic = "force-dynamic";

export default async function RoomsPage(): Promise<React.ReactNode> {
  const user = await requireRoles(["ADMIN", "TEACHER"]);
  const rooms = await listRooms();

  return (
    <div className="min-w-0">
      <PageHeader layout="inline" scene="rooms" title="ห้องและสถานที่" subtitle="จัดการพื้นที่เรียน อาคาร และความจุของแต่ละห้อง"
        details={[{ label: "สถานที่ในทะเบียน", value: `${rooms.length.toLocaleString("th-TH")} แห่ง` }]} />
      <RoomsBrowser rooms={rooms} canManage={user.role === "ADMIN"} />
    </div>
  );
}
