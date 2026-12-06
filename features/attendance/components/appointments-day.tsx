import Form from "next/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatBangkokTime } from "@/utils/thai-date";
import type { CurrentUser } from "@/lib/dal";
import { isNonInstructionDay } from "@/features/behavior/absence-policy";
import { getAppointmentDay } from "../services/student-appointments";
import { SchoolHolidayButton, StudentAppointmentForm } from "./appointment-forms";

export default async function AppointmentsDay({ date, holidays, user }: { date: string; holidays: string[]; user: CurrentUser }) {
  const { term, roster, appointments } = await getAppointmentDay(date, user);
  const holiday = holidays.includes(date);
  const noClass = isNonInstructionDay(new Date(`${date}T00:00:00Z`), holidays);
  return (
    <>
      <section aria-label="วันนัดหมายและวันหยุด" className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-line bg-card p-4">
        <Form action="/dashboard/attendance" prefetch={false} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="mode" value="appointments" />
          <label className="space-y-1 text-sm font-medium">วันที่
            <Input type="date" name="date" defaultValue={date} required />
          </label>
          <Button type="submit" variant="outline">ดูนัดหมาย</Button>
        </Form>
        <div className="flex flex-wrap items-center gap-3">
          {noClass && <p className="rounded-full bg-brand-soft px-3 py-1 text-sm font-semibold text-brand-ink">{holiday ? "วันหยุดโรงเรียน" : "วันหยุดสุดสัปดาห์"}</p>}
          {user.role === "ADMIN" && <SchoolHolidayButton key={date} date={date} holiday={holiday} />}
        </div>
      </section>
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,.52fr)]">
        <section className="min-w-0 space-y-3" aria-labelledby="appointment-list">
          <h2 id="appointment-list" className="px-1 text-base font-bold">นัดหมายวันที่เลือก</h2>
          {appointments.length === 0 && <p className="rounded-2xl border border-line bg-card p-4 text-sm text-muted">ยังไม่มีนัดหมายในวันที่เลือก</p>}
          {appointments.map((appointment) => {
            const arrived = appointment.students.filter(({ checkInAt }) => checkInAt).length;
            return (
              <details key={appointment.id} className="min-w-0 overflow-hidden rounded-2xl border border-line bg-card">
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
        <section className="min-w-0 rounded-2xl border border-line bg-card p-4" aria-labelledby="appointment-create">
          <h2 id="appointment-create" className="mb-3 text-base font-bold">สร้างนัดหมายนักเรียน</h2>
          {term && roster.length
            ? <StudentAppointmentForm key={date} date={date} roster={roster} />
            : <p className="text-sm text-muted">{term ? "ยังไม่มีนักเรียนในห้องที่คุณรับผิดชอบ" : "เลือกวันที่อยู่ในช่วงภาคเรียนเพื่อสร้างนัดหมาย"}</p>}
        </section>
      </div>
    </>
  );
}
