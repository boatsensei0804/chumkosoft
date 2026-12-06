import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatBangkokTime } from "@/utils/thai-date";
import type { CurrentUser } from "@/lib/dal";
import { isNonInstructionDay } from "@/features/behavior/absence-policy";
import { getAppointmentDay, getAppointmentMonth } from "../services/student-appointments";
import { SchoolHolidayButton, StudentAppointmentForm } from "./appointment-forms";
import AttendanceCalendar from "./attendance-calendar";
import { attendanceDateLabel } from "./attendance-date-overview";
import { attendanceUrl } from "./attendance-room-cards";

export default async function AppointmentsDay({ date: selectedDate, month, holidays, user }: { date: string; month: string; holidays: string[]; user: CurrentUser }) {
  const [{ term, roster, appointments }, appointmentCounts] = await Promise.all([
    getAppointmentDay(selectedDate, user),
    getAppointmentMonth(month, user),
  ]);
  const holiday = holidays.includes(selectedDate);
  const weekend = isNonInstructionDay(new Date(`${selectedDate}T00:00:00Z`), []);
  const noClass = holiday || weekend;
  return (
    <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(21rem,.85fr)]">
      <AttendanceCalendar mode="appointments" month={month} selectedDate={selectedDate} days={[]} holidays={holidays} appointments={appointmentCounts} />
      <aside id="appointment-day" aria-labelledby="appointment-day-date" className="min-w-0 scroll-mt-24 space-y-4">
        <section className="rounded-2xl border border-line bg-card p-4">
          <h2 id="appointment-day-date" className="text-base font-bold text-ink-strong">{attendanceDateLabel(selectedDate)}</h2>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {noClass && <p className="rounded-full bg-warning-soft px-3 py-1 text-sm font-semibold text-warning">{weekend ? "วันหยุดสุดสัปดาห์" : "วันหยุดโรงเรียน"}</p>}
            {user.role === "ADMIN" && !weekend && <SchoolHolidayButton key={selectedDate} date={selectedDate} holiday={holiday} />}
            {noClass && <Link href={attendanceUrl("school", selectedDate, month)}
              className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-ink underline underline-offset-4">
              ดูบันทึกสแกนเข้า–ออก
            </Link>}
          </div>
        </section>
        <section className="min-w-0 space-y-3" aria-labelledby="appointment-list">
          <h2 id="appointment-list" className="px-1 text-base font-bold">นัดหมายวันที่เลือก</h2>
          {appointments.length === 0 && <p className="rounded-2xl border border-line bg-card p-4 text-sm text-muted">ยังไม่มีนัดหมายในวันที่เลือก</p>}
          {appointments.map((appointment) => {
            const arrived = appointment.students.filter(({ checkInAt }) => checkInAt).length;
            return (
              <details key={appointment.id} open={appointments.length === 1} className="min-w-0 overflow-hidden rounded-2xl border border-line bg-card">
                <summary className="cursor-pointer bg-school-panel-tint p-4">
                  <span className="ms-1 wrap-anywhere font-semibold">{appointment.title}</span>
                  <span className="mt-1 block text-sm text-muted">{appointment.startTime}–{appointment.endTime} น. · มาแล้ว {arrived}{appointment.walkIn ? "" : ` จาก ${appointment.students.length}`} คน</span>
                </summary>
                {appointment.students.length ? (
                  <Table>
                    <TableHeader><TableRow><TableHead>นักเรียน</TableHead><TableHead>เวลาเข้า</TableHead><TableHead>เวลาออก</TableHead></TableRow></TableHeader>
                    <TableBody>{appointment.students.map((student) => (
                      <TableRow key={student.id}>
                        <TableCell className="whitespace-normal"><span className="font-medium">{student.name}</span><span className="block text-xs text-muted">{student.classroom} · {student.code}</span></TableCell>
                        <TableCell>{student.checkInAt ? formatBangkokTime(student.checkInAt) : <span className="text-muted">{student.checkOutAt ? "ไม่มีเวลาเข้า" : "ยังไม่มา"}</span>}</TableCell>
                        <TableCell>{student.checkOutAt ? formatBangkokTime(student.checkOutAt) : "—"}</TableCell>
                      </TableRow>
                    ))}</TableBody>
                  </Table>
                ) : <p className="p-4 text-sm text-muted">{appointment.walkIn ? "ยังไม่มีรายการสแกนในช่วงนัด" : "ไม่มีรายชื่อนักเรียนที่ดูได้"}</p>}
              </details>
            );
          })}
        </section>
        <details key={selectedDate} open={appointments.length === 0} className="min-w-0 rounded-2xl border border-line bg-card p-4">
          <summary className="cursor-pointer text-base font-bold text-ink-strong">สร้างนัดหมายนักเรียน</summary>
          <div className="mt-3">
            {term && roster.length
              ? <StudentAppointmentForm date={selectedDate} roster={roster} />
              : <p className="text-sm text-muted">{term ? "ยังไม่มีนักเรียนในห้องที่คุณรับผิดชอบ" : "เลือกวันที่อยู่ในช่วงภาคเรียนเพื่อสร้างนัดหมาย"}</p>}
          </div>
        </details>
      </aside>
    </div>
  );
}
