import Form from "next/form";
import Link from "next/link";
import { ArrowUpRight, CalendarDays, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Clock3, LogIn, LogOut, Search, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { AttendanceCalendarDay } from "@/features/attendance/types";
import AttendanceCalendar from "./attendance-calendar";
import { attendanceDateLabel } from "./attendance-date-overview";
import { attendanceUrl, rosterTriggerId } from "./attendance-room-cards";

const statuses = [
  { key: "all", label: "นักเรียนทั้งหมด", icon: UsersRound, tone: "text-brand-ink" },
  { key: "on-time", label: "ตรงเวลา", icon: CheckCircle2, tone: "text-success" },
  { key: "late", label: "มาสาย", icon: Clock3, tone: "text-warning" },
  { key: "review", label: "ยังไม่มีเวลาเข้า", icon: LogIn, tone: "text-ink" },
  { key: "missing-exit", label: "ยังไม่มีเวลาออก", icon: LogOut, tone: "text-warning" },
] as const;

export function schoolEntryOverviewFilters(expectExit: boolean, status?: string, q?: string) {
  return {
    status: statuses.find((item) => item.key === status && (item.key !== "missing-exit" || expectExit))?.key ?? "all",
    q: typeof q === "string" ? q.trim().slice(0, 80) : "",
  };
}

type Room = { id: string; code: string; gradeLevel: string; total: number; present: number; late: number; left: number };

const roomColumns = [
  { key: "all", label: "ทั้งหมด" },
  { key: "on-time", label: "ตรงเวลา", tone: "text-success" },
  { key: "late", label: "มาสาย", tone: "text-warning" },
  { key: "review", label: "ยังไม่มีเวลาเข้า" },
  { key: "left", label: "บันทึกออกแล้ว" },
] as const satisfies readonly { key: keyof ReturnType<typeof statusCounts> | "left"; label: string; tone?: string }[];

function statusCounts(room: Pick<Room, "total" | "present" | "late" | "left">) {
  return {
    all: room.total,
    "on-time": room.present - room.late,
    late: room.late,
    review: room.total - room.present,
    "missing-exit": room.present - room.left,
  };
}

function adjacentDate(value: string, offset: number): string | undefined {
  const day = new Date(`${value}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + offset);
  const iso = day.toISOString();
  return /^\d{4}-/.test(iso) ? iso.slice(0, 10) : undefined;
}

export default function SchoolEntryOverview({ rooms, days, date, month, today, holidays, expectExit, filters }: {
  rooms: Room[];
  days: AttendanceCalendarDay[];
  date: string;
  month: string;
  today: string;
  holidays?: readonly string[];
  expectExit: boolean;
  filters: ReturnType<typeof schoolEntryOverviewFilters>;
}) {
  const { q, status } = filters;
  const keyword = q.toLocaleLowerCase("th");
  const matchingRooms = rooms.filter((room) => `${room.code} ${room.gradeLevel}`.toLocaleLowerCase("th").includes(keyword));
  const rows = matchingRooms.filter((room) => status === "all" || statusCounts(room)[status] > 0);
  const totals = matchingRooms.reduce((sum, room) => ({
    total: sum.total + room.total, present: sum.present + room.present, late: sum.late + room.late, left: sum.left + room.left,
  }), { total: 0, present: 0, late: 0, left: 0 });
  const counts = statusCounts(totals);
  const overviewParams = { ...(q && { q }), ...(status !== "all" && { status }) };
  const hrefForStatus = (key: typeof status) => attendanceUrl("school", date, month, { ...(q && { q }), ...(key !== "all" && { status: key }) });
  const amount = (value: number) => value.toLocaleString("th-TH");
  const previous = adjacentDate(date, -1);
  const next = adjacentDate(date, 1);

  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(15rem,0.34fr)] xl:items-start">
      <div className="min-w-0 space-y-4">
        <section aria-label="ค้นหาและเลือกวันที่" className="rounded-2xl border border-line bg-card p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Form action="/dashboard/attendance" prefetch={false} scroll={false} className="flex min-w-0 flex-1 items-center gap-2 sm:max-w-xs">
              <input type="hidden" name="mode" value="school" />
              <input type="hidden" name="date" value={date} />
              <input type="hidden" name="month" value={month} />
              {status !== "all" && <input type="hidden" name="status" value={status} />}
              <Input key={q} type="search" name="q" defaultValue={q} aria-label="ค้นหาห้องหรือระดับชั้น" placeholder="ค้นหาห้องหรือระดับชั้น" maxLength={80} className="min-h-11 min-w-0" />
              <Button variant="outline" size="icon" className="size-11" type="submit" aria-label="ค้นหา"><Search aria-hidden="true" /></Button>
            </Form>
            <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
              <div className="flex min-w-0 flex-1 items-center justify-between rounded-xl border border-line bg-surface sm:flex-none">
                {previous && <Button asChild size="icon" variant="ghost" className="size-11" aria-label="วันก่อนหน้า">
                  <Link href={attendanceUrl("school", previous, previous.slice(0, 7), overviewParams)} prefetch={false} scroll={false}><ChevronLeft aria-hidden="true" /></Link>
                </Button>}
                <time dateTime={date} className="px-1 text-center text-sm font-semibold text-ink-strong sm:px-2">{attendanceDateLabel(date)}</time>
                {next && <Button asChild size="icon" variant="ghost" className="size-11" aria-label="วันถัดไป">
                  <Link href={attendanceUrl("school", next, next.slice(0, 7), overviewParams)} prefetch={false} scroll={false}><ChevronRight aria-hidden="true" /></Link>
                </Button>}
              </div>
              <Button asChild variant="ghost" className="min-h-11 text-brand-ink">
                <Link href={attendanceUrl("school", today, today.slice(0, 7), overviewParams)} prefetch={false} scroll={false}>วันนี้</Link>
              </Button>
            </div>
          </div>
          <details className="group mt-3 border-t border-line pt-2">
            <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 rounded-lg px-2 text-sm font-semibold text-brand-ink hover:bg-surface [&::-webkit-details-marker]:hidden">
              <CalendarDays aria-hidden="true" className="size-4" /> ปฏิทินเช็กชื่อ <ChevronDown aria-hidden="true" className="size-4 group-open:rotate-180" />
            </summary>
            <div className="pt-2"><AttendanceCalendar mode="school" month={month} selectedDate={date} days={days} holidays={holidays} /></div>
          </details>
        </section>

        <section aria-labelledby="attendance-rooms-title" className="min-w-0 overflow-hidden rounded-2xl border border-line bg-card">
          <div className="border-b border-line p-3 sm:p-4">
            <h2 id="attendance-rooms-title" tabIndex={-1} className="scroll-mt-20 text-lg font-bold text-ink-strong">บันทึกเข้า–ออกตามห้อง</h2>
            {status === "missing-exit" && <p className="mt-1 text-sm text-muted">แสดงเฉพาะห้องที่ยังมีนักเรียนไม่มีเวลาออก</p>}
            <nav aria-label="กรองห้องตามสถานะเข้าออก" className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {statuses.filter(({ key }) => key !== "missing-exit").map(({ key, label, icon: Icon, tone }) => (
                <Link key={key} href={hrefForStatus(key)} aria-current={status === key ? "true" : undefined} prefetch={false} scroll={false}
                  className={cn("flex min-h-18 min-w-0 flex-col justify-between gap-1 rounded-xl border px-3 py-2 text-sm hover:border-brand", status === key ? "border-brand bg-brand-softer" : "border-line bg-surface/70", tone)}>
                  <span className="flex items-center gap-1.5 text-xs font-semibold"><Icon aria-hidden="true" className="size-4 shrink-0" />{label}</span>
                  <strong className="text-lg tabular-nums">{amount(counts[key])} <span className="text-xs font-medium">คน</span></strong>
                </Link>
              ))}
            </nav>
          </div>

          {rows.length > 0 ? (
            <Table aria-label="ตารางบันทึกเข้า–ออกตามห้อง" className="lg:min-w-[34rem]">
              <TableHeader className="bg-surface-2">
                <TableRow>
                  <TableHead scope="col" className="ps-4">ห้องเรียน</TableHead>
                  {roomColumns.map(({ key, label }) => (
                    <TableHead key={key} scope="col" className="hidden text-right last:pe-4 lg:table-cell">{label}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((room) => {
                  const values = { ...statusCounts(room), left: room.left };
                  const filter = status === "all" ? (date <= today ? "exceptions" : undefined) : status;
                  const href = attendanceUrl("school", date, month, { ...overviewParams, classroom: room.id, ...(filter && { filter }) });
                  return (
                    <TableRow key={room.id} className="border-line">
                      <TableCell className="ps-4">
                        <Link id={rosterTriggerId(room.id)} href={href} prefetch={false} scroll={false} aria-haspopup="dialog"
                          aria-label={`ดูรายชื่อห้อง ${room.code}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-md font-semibold text-brand-ink hover:underline">
                          ห้อง {room.code} <ArrowUpRight aria-hidden="true" className="size-4" />
                        </Link>
                        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 pb-3 text-xs sm:grid-cols-3 lg:hidden">
                          {roomColumns.map((column) => (
                            <div key={column.key} className="flex flex-wrap items-baseline gap-x-1.5">
                              <dt className="whitespace-normal text-muted">{column.label}</dt>
                              <dd className={cn("font-semibold tabular-nums", "tone" in column && column.tone)}>{amount(values[column.key])}</dd>
                            </div>
                          ))}
                        </dl>
                      </TableCell>
                      {roomColumns.map((column) => (
                        <TableCell key={column.key} className={cn("hidden text-right tabular-nums last:pe-4 lg:table-cell", "tone" in column && column.tone)}>
                          {amount(values[column.key])}
                        </TableCell>
                      ))}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          ) : <p className="p-5 text-sm text-muted">{rooms.length ? "ไม่พบห้องเรียนตามตัวกรองที่เลือก" : "ยังไม่มีห้องเรียนให้แสดง"}</p>}
        </section>
      </div>

      <aside aria-labelledby="school-entry-follow-up" className="min-w-0 overflow-hidden rounded-2xl border border-line bg-card">
        <div className="border-b border-line bg-school-panel-tint p-4">
          <h2 id="school-entry-follow-up" className="font-bold text-ink-strong">สรุปวันที่เลือก</h2>
          <p className="mt-1 text-sm text-muted">{attendanceDateLabel(date)}</p>
        </div>
        <dl className="grid grid-cols-2 gap-2 border-b border-line p-4">
          <div className="rounded-xl bg-success-soft p-3 text-success">
            <dt className="text-xs font-semibold">บันทึกเข้าแล้ว</dt>
            <dd className="mt-1 font-bold tabular-nums">{amount(totals.present)} คน</dd>
          </div>
          <div className="rounded-xl bg-brand-softer p-3 text-brand-ink">
            <dt className="text-xs font-semibold">บันทึกออกแล้ว</dt>
            <dd className="mt-1 font-bold tabular-nums">{amount(totals.left)} คน</dd>
          </div>
        </dl>
        {date <= today && <div className="p-4">
          <h3 className="text-sm font-bold text-ink-strong">รายการที่ต้องติดตาม</h3>
          <ul className="mt-2 divide-y divide-line">
            {statuses.filter(({ key }) => key === "review" || (expectExit && key === "missing-exit")).map(({ key, label, icon: Icon }) => (
              <li key={key}>
                <Link href={`${hrefForStatus(key)}#attendance-rooms-title`} prefetch={false} aria-current={status === key ? "true" : undefined}
                  className="flex min-h-11 items-center gap-2 rounded-md text-sm font-semibold text-brand-ink hover:underline">
                  <Icon aria-hidden="true" className="size-4 shrink-0" />
                  <span className="min-w-0 flex-1">{label}</span>
                  <span className="shrink-0 tabular-nums">{amount(counts[key])} คน</span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs leading-relaxed text-muted">รายการที่ยังไม่มีบันทึกจากเครื่องหรือเจ้าหน้าที่</p>
        </div>}
      </aside>
    </div>
  );
}
