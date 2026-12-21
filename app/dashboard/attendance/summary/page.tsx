import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, CalendarDays, ChartNoAxesCombined, ClockArrowDown, ClockArrowUp, FileDown, FileSpreadsheet, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import PageHeader from "@/features/dashboard/components/page-header";
import { STAFF_ROLES } from "@/features/auth/roles";
import { requireRoles } from "@/lib/dal";
import { getSchoolEntrySummary, getSchoolEntrySummaryPeriods } from "@/features/attendance/services/school-entry-service";
import type { SchoolEntryGroupBy } from "@/features/attendance/services/school-entry-summary";

export const metadata: Metadata = { title: "สรุปการเข้า–ออก · chumkosoft" };
export const dynamic = "force-dynamic";

type Preset = "day" | "week" | "month" | "term" | "year" | "custom";
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const groupOptions: { key: SchoolEntryGroupBy; label: string }[] = [
  { key: "day", label: "รายวัน" }, { key: "week", label: "รายสัปดาห์" }, { key: "month", label: "รายเดือน" },
  { key: "term", label: "รายเทอม" }, { key: "year", label: "รายปีการศึกษา" },
];
const weekdayOptions = [{ day: 1, label: "จันทร์" }, { day: 2, label: "อังคาร" }, { day: 3, label: "พุธ" }, { day: 4, label: "พฤหัสบดี" }, { day: 5, label: "ศุกร์" }, { day: 6, label: "เสาร์" }, { day: 0, label: "อาทิตย์" }];

function todayBangkok(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());
}

function validDate(value?: string): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function dateRange(preset: Preset, today: string, active?: Awaited<ReturnType<typeof getSchoolEntrySummaryPeriods>>) {
  const date = new Date(`${today}T00:00:00.000Z`);
  if (preset === "week") {
    const start = new Date(date);
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 6);
    return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
  }
  if (preset === "month") {
    return { from: `${today.slice(0, 7)}-01`, to: new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).toISOString().slice(0, 10) };
  }
  if (preset === "term" && active) return { from: active.startDate.toISOString().slice(0, 10), to: active.endDate.toISOString().slice(0, 10) };
  if (preset === "year" && active) return { from: active.academicYear.startDate.toISOString().slice(0, 10), to: active.academicYear.endDate.toISOString().slice(0, 10) };
  return { from: today, to: today };
}

function compactDate(iso: string): string {
  return new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
}

function number(value: number): string { return value.toLocaleString("th-TH"); }

export default async function SchoolEntrySummaryPage({ searchParams }: { searchParams: SearchParams }): Promise<React.ReactNode> {
  const user = await requireRoles(STAFF_ROLES);
  const advisorStaffId = user.role === "ADMIN" ? null : user.staffId ?? "__no_staff__";
  const params = await searchParams;
  const active = await getSchoolEntrySummaryPeriods();
  const presetParam = firstParam(params.preset);
  const fromParam = firstParam(params.from);
  const toParam = firstParam(params.to);
  const groupParam = firstParam(params.groupBy);
  const requestedPreset = ["day", "week", "month", "term", "year", "custom"].includes(presetParam ?? "") ? presetParam as Preset : "day";
  const automaticRange = dateRange(requestedPreset, todayBangkok(), active);
  const from = requestedPreset === "custom" && validDate(fromParam) ? fromParam : automaticRange.from;
  const to = requestedPreset === "custom" && validDate(toParam) ? toParam : automaticRange.to;
  const safeFrom = from <= to ? from : to;
  const safeTo = from <= to ? to : from;
  const groupBy = groupOptions.some(({ key }) => key === groupParam)
    ? groupParam as SchoolEntryGroupBy
    : requestedPreset === "custom" ? "day" : requestedPreset;
  const requestedWeekdays = (Array.isArray(params.weekdays) ? params.weekdays : params.weekdays ? [params.weekdays] : [])
    .map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6);
  const selectedWeekdays = requestedWeekdays.length ? [...new Set(requestedWeekdays)] : [1, 2, 3, 4, 5];
  const report = await getSchoolEntrySummary(safeFrom, safeTo, groupBy, advisorStaffId, selectedWeekdays);
  const currentPreset = requestedPreset === "custom" ? "custom" : requestedPreset;
  const rangeLabel = safeFrom === safeTo ? compactDate(safeFrom) : `${compactDate(safeFrom)} – ${compactDate(safeTo)}`;
  const exportParams = new URLSearchParams({ from: safeFrom, to: safeTo, groupBy });
  if (groupBy === "week") selectedWeekdays.forEach((day) => exportParams.append("weekdays", String(day)));
  const exportHref = `/dashboard/attendance/summary/export?${exportParams}`;
  const selectedExportClassroom = firstParam(params.exportClassroom) ?? "";

  return (
    <>
      <PageHeader layout="inline" pose="schedule" title="สรุปการเข้า–ออกโรงเรียน"
        subtitle="ดูจำนวนนักเรียนที่มาโรงเรียนและบันทึกเข้า–ออก แยกตามห้องและช่วงเวลา"
        details={[{ label: "ช่วงวันที่", value: rangeLabel }, { label: "จัดกลุ่ม", value: groupOptions.find(({ key }) => key === groupBy)?.label ?? "รายวัน" }]}
        actions={<>
          <form action="/dashboard/attendance/summary/export/details" method="get" className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="from" value={safeFrom} />
            <input type="hidden" name="to" value={safeTo} />
            <input type="hidden" name="groupBy" value={groupBy} />
            {groupBy === "week" ? selectedWeekdays.map((day) => <input key={day} type="hidden" name="weekdays" value={day} />) : null}
            <label htmlFor="summary-export-classroom" className="sr-only">เลือกห้องเรียนสำหรับส่งออก</label>
            <select id="summary-export-classroom" name="classroom" defaultValue={selectedExportClassroom} className="h-10 min-w-36 rounded-md border border-input bg-card px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
              <option value="">ทุกห้อง</option>
              {report?.classrooms.map((room) => <option key={room.classroomId} value={room.classroomId}>ห้อง {room.classroomCode}</option>)}
            </select>
            <Button type="submit" name="format" value="csv" variant="outline"><FileSpreadsheet aria-hidden="true" />ส่งออก CSV รายคน</Button>
            <Button type="submit" name="format" value="pdf" variant="outline"><FileDown aria-hidden="true" />ส่งออก PDF รายคน</Button>
          </form>
          <Button asChild variant="default"><Link href={exportHref}><FileDown aria-hidden="true" />ดาวน์โหลดรายงาน PDF</Link></Button>
          <Button asChild variant="outline"><Link href="/dashboard/attendance?mode=school"><ArrowLeft aria-hidden="true" />กลับหน้าเช็กชื่อ</Link></Button>
        </>} />

      <div className="space-y-5">
        <section aria-label="เลือกช่วงวันที่" className="rounded-2xl border border-line bg-card p-4 shadow-school-panel sm:p-5">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-ink"><CalendarDays aria-hidden="true" className="size-5" /></span>
            <div><h2 className="font-bold text-ink-strong">ช่วงเวลาที่ต้องการดู</h2><p className="mt-0.5 text-sm text-muted">เลือกช่วงลัด หรือกำหนดวันที่เริ่มต้นและสิ้นสุดเอง</p></div>
          </div>
          <nav aria-label="เลือกช่วงเวลาลัด" className="mt-4 flex flex-wrap gap-2">
            {(["day", "week", "month", "term", "year"] as const).map((preset) => {
              const range = dateRange(preset, todayBangkok(), active);
              const label = groupOptions.find(({ key }) => key === preset)!.label;
              const isAvailable = preset !== "term" && preset !== "year" || Boolean(active);
              return isAvailable ? (
                <Button key={preset} asChild variant={currentPreset === preset ? "default" : "outline"} size="sm" className="min-h-11">
                <Link href={`/dashboard/attendance/summary?${(() => { const query = new URLSearchParams({ preset, from: range.from, to: range.to, groupBy: preset }); if (preset === "week") [1, 2, 3, 4, 5].forEach((day) => query.append("weekdays", String(day))); return query; })()}`} aria-current={currentPreset === preset ? "page" : undefined}>{label}</Link>
                </Button>
              ) : <Button key={preset} type="button" variant="outline" size="sm" className="min-h-11" disabled title="ยังไม่มีภาคเรียนหรือปีการศึกษาที่กำลังใช้งาน">{label}</Button>;
            })}
          </nav>
          <form action="/dashboard/attendance/summary" method="get" className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-2 xl:grid-cols-[minmax(10rem,1fr)_minmax(10rem,1fr)_minmax(12rem,1fr)_auto] xl:items-end">
            <input type="hidden" name="preset" value="custom" />
            <div className="grid gap-1.5"><label htmlFor="summary-from" className="text-sm font-semibold text-ink">ตั้งแต่วันที่</label><Input id="summary-from" name="from" type="date" value={safeFrom} required /></div>
            <div className="grid gap-1.5"><label htmlFor="summary-to" className="text-sm font-semibold text-ink">ถึงวันที่</label><Input id="summary-to" name="to" type="date" value={safeTo} required /></div>
            <div className="grid gap-1.5"><label htmlFor="summary-group" className="text-sm font-semibold text-ink">จัดกลุ่มผลสรุป</label>
              <select id="summary-group" name="groupBy" defaultValue={groupBy} className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
                {groupOptions.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
              </select>
            </div>
            {groupBy === "week" ? <fieldset className="grid gap-2 sm:col-span-2 xl:col-span-4">
              <legend className="text-sm font-semibold text-ink">วันที่นับในสัปดาห์ <span className="font-normal text-muted">(ค่าเริ่มต้น จันทร์–ศุกร์ เลือกวันอื่นได้)</span></legend>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {weekdayOptions.map(({ day, label }) => <label key={day} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line px-3 text-sm text-ink">
                  <input type="checkbox" name="weekdays" value={day} defaultChecked={selectedWeekdays.includes(day)} className="size-4 accent-brand" />{label}
                </label>)}
              </div>
            </fieldset> : null}
            <Button type="submit" className="min-h-10"><ChartNoAxesCombined aria-hidden="true" />แสดงสรุป</Button>
          </form>
        </section>

        <section aria-labelledby="summary-total-title">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <div><h2 id="summary-total-title" className="text-lg font-bold text-ink-strong">ภาพรวมทั้งโรงเรียน</h2><p className="mt-0.5 text-sm text-muted">{rangeLabel} · นับจำนวนนักเรียนไม่ซ้ำและจำนวนครั้งแยกกัน</p></div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <MetricCard icon={UsersRound} label="นักเรียนในทะเบียน" value={report?.enrolledStudents ?? 0} caption="คนในช่วงที่เลือก" tone="brand" />
            <MetricCard icon={UsersRound} label="มาโรงเรียน" value={report?.totals.students ?? 0} caption="คน ไม่ซ้ำในช่วงที่เลือก" tone="blue" />
            <MetricCard icon={ClockArrowUp} label="บันทึกเข้าโรงเรียน" value={report?.totals.checkIns ?? 0} caption="ครั้ง" tone="success" />
            <MetricCard icon={ClockArrowDown} label="บันทึกออกจากโรงเรียน" value={report?.totals.checkOuts ?? 0} caption="ครั้ง" tone="brand" />
            <MetricCard icon={ChartNoAxesCombined} label="มาสาย" value={report?.totals.late ?? 0} caption="ครั้ง" tone="warning" />
          </div>
        </section>

        <section aria-labelledby="summary-classrooms-title" className="overflow-hidden rounded-2xl border border-line bg-card">
          <div className="border-b border-line px-4 py-4 sm:px-5">
            <h2 id="summary-classrooms-title" className="font-bold text-ink-strong">แยกตามห้องเรียน</h2>
            <p className="mt-1 text-sm text-muted">แสดงทุกห้องในช่วงที่เลือก รวมถึงห้องที่ยังไม่มีรายการเข้า–ออก</p>
          </div>
          {report?.classrooms.length ? (
            <Table aria-labelledby="summary-classrooms-title">
              <TableHeader><TableRow className="bg-brand-softer hover:bg-brand-softer"><TableHead>ห้องเรียน</TableHead><TableHead className="text-right">นักเรียนในห้อง</TableHead><TableHead className="text-right">มาไม่ซ้ำ</TableHead><TableHead className="text-right">เข้า</TableHead><TableHead className="text-right">ออก</TableHead><TableHead className="text-right">มาสาย</TableHead></TableRow></TableHeader>
              <TableBody>{report.classrooms.map((room) => <TableRow key={room.classroomId}>
                <TableCell className="font-semibold text-ink-strong">ห้อง {room.classroomCode}<span className="ms-2 text-xs font-normal text-muted">{room.gradeLevel}</span></TableCell>
                <TableCell className="text-right tabular-nums">{number(room.enrolledStudents)} คน</TableCell><TableCell className="text-right tabular-nums">{number(room.students)} คน</TableCell><TableCell className="text-right tabular-nums">{number(room.checkIns)}</TableCell><TableCell className="text-right tabular-nums">{number(room.checkOuts)}</TableCell><TableCell className="text-right tabular-nums">{number(room.late)}</TableCell>
              </TableRow>)}</TableBody>
            </Table>
          ) : <p className="p-5 text-sm text-muted">ไม่มีห้องเรียนในช่วงวันที่เลือก</p>}
        </section>

        <section aria-labelledby="summary-periods-title" className="overflow-hidden rounded-2xl border border-line bg-card">
          <div className="border-b border-line px-4 py-4 sm:px-5"><h2 id="summary-periods-title" className="font-bold text-ink-strong">แนวโน้ม{groupOptions.find(({ key }) => key === groupBy)?.label.toLowerCase()}</h2><p className="mt-1 text-sm text-muted">จำนวนคนแสดงเป็นนักเรียนไม่ซ้ำภายในแต่ละช่วง ส่วนเข้า–ออกและมาสายแสดงเป็นจำนวนครั้ง</p></div>
          {report?.periods.length ? <Table aria-labelledby="summary-periods-title">
            <TableHeader><TableRow className="bg-brand-softer hover:bg-brand-softer"><TableHead>ช่วงเวลา</TableHead><TableHead className="text-right">นักเรียนไม่ซ้ำ</TableHead><TableHead className="text-right">เข้า</TableHead><TableHead className="text-right">ออก</TableHead><TableHead className="text-right">มาสาย</TableHead></TableRow></TableHeader>
            <TableBody>{report.periods.map((period) => <TableRow key={period.key}><TableCell className="font-semibold text-ink">{period.label}</TableCell><TableCell className="text-right tabular-nums">{number(period.students)} คน</TableCell><TableCell className="text-right tabular-nums">{number(period.checkIns)}</TableCell><TableCell className="text-right tabular-nums">{number(period.checkOuts)}</TableCell><TableCell className="text-right tabular-nums">{number(period.late)}</TableCell></TableRow>)}</TableBody>
          </Table> : <p className="p-5 text-sm text-muted">ยังไม่มีข้อมูลเข้า–ออกในช่วงวันที่เลือก</p>}
        </section>

        <section aria-labelledby="summary-late-title" className="overflow-hidden rounded-2xl border border-line bg-card">
          <div className="border-b border-line px-4 py-4 sm:px-5"><h2 id="summary-late-title" className="font-bold text-ink-strong">รายชื่อนักเรียนที่มาสาย</h2><p className="mt-1 text-sm text-muted">แสดงแยกตามครั้ง พร้อมวันที่ เวลาเข้า และห้องเรียน · {number(report?.lateStudents.length ?? 0)} รายการ</p></div>
          {report?.lateStudents.length ? <Table aria-labelledby="summary-late-title">
            <TableHeader><TableRow className="bg-brand-softer hover:bg-brand-softer"><TableHead>วันที่</TableHead><TableHead>ชื่อ–นามสกุล</TableHead><TableHead>ห้องเรียน</TableHead><TableHead className="text-right">เวลาเข้า</TableHead></TableRow></TableHeader>
            <TableBody>{report.lateStudents.map((student, index) => <TableRow key={`${student.studentId}-${student.date.toISOString()}-${index}`}>
              <TableCell className="whitespace-nowrap">{compactDate(student.date.toISOString().slice(0, 10))}</TableCell><TableCell className="font-semibold text-ink-strong">{student.studentName}</TableCell><TableCell>{student.classroomCode}</TableCell><TableCell className="text-right tabular-nums">{new Intl.DateTimeFormat("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok", hourCycle: "h23" }).format(student.checkInAt)} น.</TableCell>
            </TableRow>)}</TableBody>
          </Table> : <p className="p-5 text-sm text-muted">ไม่มีรายการมาสายในช่วงวันที่เลือก</p>}
        </section>

        <section aria-labelledby="summary-daily-rooms-title" className="overflow-hidden rounded-2xl border border-line bg-card">
          <div className="border-b border-line px-4 py-4 sm:px-5"><h2 id="summary-daily-rooms-title" className="font-bold text-ink-strong">สรุปแต่ละห้องในแต่ละวัน</h2><p className="mt-1 text-sm text-muted">แสดงห้องที่มีบันทึกเข้า–ออกในวันนั้น · {number(report?.dailyClassrooms.length ?? 0)} รายการห้อง/วัน{groupBy === "week" ? ` · นับเฉพาะ ${selectedWeekdays.map((day) => weekdayOptions.find((option) => option.day === day)?.label).join(", ")}` : ""}</p></div>
          {report?.dailyClassrooms.length ? <Table aria-labelledby="summary-daily-rooms-title">
            <TableHeader><TableRow className="bg-brand-softer hover:bg-brand-softer"><TableHead>วันที่</TableHead><TableHead>ห้องเรียน</TableHead><TableHead className="text-right">มาไม่ซ้ำ</TableHead><TableHead className="text-right">เข้า</TableHead><TableHead className="text-right">ออก</TableHead><TableHead className="text-right">มาสาย</TableHead></TableRow></TableHeader>
            <TableBody>{report.dailyClassrooms.map((row) => <TableRow key={`${row.date.toISOString()}-${row.classroomId}`}>
              <TableCell className="whitespace-nowrap">{compactDate(row.date.toISOString().slice(0, 10))}</TableCell><TableCell className="font-semibold text-ink-strong">{row.classroomCode}</TableCell><TableCell className="text-right tabular-nums">{number(row.students)} คน</TableCell><TableCell className="text-right tabular-nums">{number(row.checkIns)}</TableCell><TableCell className="text-right tabular-nums">{number(row.checkOuts)}</TableCell><TableCell className="text-right tabular-nums">{number(row.late)}</TableCell>
            </TableRow>)}</TableBody>
          </Table> : <p className="p-5 text-sm text-muted">ไม่มีรายการเข้า–ออกในแต่ละห้องของช่วงวันที่เลือก</p>}
        </section>
      </div>
    </>
  );
}

function MetricCard({ icon: Icon, label, value, caption, tone }: { icon: typeof UsersRound; label: string; value: number; caption: string; tone: "brand" | "success" | "blue" | "warning" }): React.ReactNode {
  const color = { brand: "bg-brand-soft text-brand-ink", success: "bg-success-soft text-success", blue: "bg-blue-soft text-blue-ink", warning: "bg-warning-soft text-warning" }[tone];
  return <article className="flex min-w-0 items-start gap-3 rounded-2xl border border-line bg-card p-4 shadow-school-panel sm:p-5">
    <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${color}`}><Icon aria-hidden="true" className="size-5" /></span>
    <div className="min-w-0"><h3 className="text-sm font-semibold text-muted">{label}</h3><p className="mt-1 text-2xl font-bold tabular-nums text-ink-strong">{number(value)} <span className="text-sm font-medium">{caption}</span></p></div>
  </article>;
}
