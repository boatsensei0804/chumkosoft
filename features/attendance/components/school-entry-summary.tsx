import Link from "next/link";
import { ChevronDown } from "lucide-react";
import StatusDistribution from "@/components/ui/status-distribution";
import type { SchoolEntryRoster } from "@/features/attendance/types";

/** Daily gate overview, using the same advisor-scoped roster as the detail view. */
export default function SchoolEntrySummary({ roster, classrooms, month }: {
  roster: SchoolEntryRoster;
  classrooms: { id: string; code: string }[];
  month: string;
}): React.ReactNode {
  const rooms = classrooms.map((room) => {
    const students = roster.students.filter((student) => student.classroomCode === room.code);
    const arrived = students.filter((student) => student.checkInAt);
    return {
      ...room,
      total: students.length,
      present: arrived.length,
      late: arrived.filter((student) => student.isLate).length,
      awaiting: students.length - arrived.length,
    };
  });

  if (!rooms.length || !roster.students.length) return null;

  return (
    <details className="group/rooms rounded-2xl border border-line bg-card">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-2 text-sm font-semibold text-ink-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand [&::-webkit-details-marker]:hidden">
        สรุปแยกตามห้องเรียน <ChevronDown className="size-4 shrink-0 text-muted group-open/rooms:rotate-180" aria-hidden="true" />
      </summary>
      <div className="grid gap-2 px-4 pb-4 lg:grid-cols-2">
        {rooms.map((room) => (
          <article key={room.id} className="rounded-xl border border-line p-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-semibold text-ink-strong">ห้อง {room.code}</h3>
                <p className="mt-1 text-sm text-muted">มาแล้ว {room.present}/{room.total} คน · {room.total ? Math.round(room.present / room.total * 100) : 0}%</p>
              </div>
              <Link className="inline-flex min-h-11 shrink-0 items-center text-sm font-semibold text-brand-ink underline-offset-4 hover:underline" prefetch={false}
                href={`/dashboard/attendance?${new URLSearchParams({ mode: "school", date: roster.date, classroom: room.id, month, ...(room.awaiting > 0 ? { filter: "review" } : {}) })}#school-entry-roster`}
                aria-label={`${room.awaiting > 0 ? "ดูผู้ที่ยังไม่มีบันทึกเข้า" : "ดูรายชื่อ"} ห้อง ${room.code}`}>
                {room.awaiting > 0 ? `รอตรวจ ${room.awaiting} คน` : "ดูรายชื่อ"}
              </Link>
            </div>
            <StatusDistribution
              className="mt-3"
              label={`สัดส่วนการเข้าโรงเรียน ห้อง ${room.code}`}
              unit="คน"
              items={[
                { label: "มาตรงเวลา", value: room.present - room.late, tone: "success" },
                { label: "มาสาย", value: room.late, tone: "warning" },
                { label: "ยังไม่มีบันทึกเข้า", value: room.awaiting, tone: "slate" },
              ]}
            />
          </article>
        ))}
      </div>
    </details>
  );
}
