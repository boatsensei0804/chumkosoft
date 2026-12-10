import { getScanSetting } from "@/features/kiosk/repositories/kiosk-repository";
import { formatBangkokTime } from "@/utils/thai-date";
import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, ChartNoAxesCombined, Clock3, ScanLine, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import MascotEmptyState from "@/components/ui/mascot-empty-state";
import PageHeader from "@/features/dashboard/components/page-header";
import AttendanceModeTabs from "@/features/attendance/components/attendance-mode-tabs";
import AppointmentsDay from "@/features/attendance/components/appointments-day";
import { schoolHolidayDates } from "@/features/attendance/services/school-holidays";
import AttendanceRoster from "@/features/attendance/components/attendance-roster";
import SchoolEntryOverview, { schoolEntryOverviewFilters } from "@/features/attendance/components/school-entry-overview";
import SchoolEntryRoster from "@/features/attendance/components/school-entry-roster";
import AttendanceDateOverview, { attendanceDateLabel } from "@/features/attendance/components/attendance-date-overview";
import AttendanceRoomCards, { attendanceUrl, homeroomDistribution, rosterTriggerId } from "@/features/attendance/components/attendance-room-cards";
import AttendanceRosterDialog from "@/features/attendance/components/attendance-roster-dialog";
import type { DailyClassSummary } from "@/features/attendance/types";
import DailyRollCallRoster from "@/features/attendance/components/daily-roll-call-roster";
import { getClassAttendanceOverview, getNextTeachingSlot, getRoster } from "@/features/attendance/services/attendance-service";
import { getSchoolEntryOverview, getSchoolEntryCalendar, getSchoolEntryRoster } from "@/features/attendance/services/school-entry-service";
import { getDailyRollCallCalendar, getDailyRollCallOverview, getDailyClassRoster } from "@/features/attendance/services/daily-roll-call-service";
import { getAbsencePreview } from "@/features/behavior/services/absence-service";
import { requireRoles } from "@/lib/dal";
import { STAFF_ROLES } from "@/features/auth/roles";

export const metadata: Metadata = {
  title: "เช็คชื่อ · chumkosoft",
};

export const dynamic = "force-dynamic";

function todayInBangkok(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());
}

function attendanceDate(value: unknown): string {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const parsed = new Date(`${value}T00:00:00Z`);
    if (!Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value) return value;
  }
  return todayInBangkok();
}

interface AttendancePageProps {
  searchParams: Promise<{ mode?: string; offering?: string; classroom?: string; date?: string; month?: string; filter?: string; status?: string; q?: string }>;
}

const attendanceDescriptions = {
  class: "เลือกวันที่และวิชาเพื่อบันทึกการเข้าเรียนรายคาบ",
  homeroom: "บันทึกสถานะนักเรียนประจำวันและติดตามห้องที่เช็คชื่อแล้ว",
  school: "ดูเวลาเข้า–ออกโรงเรียนจากจุดสแกนและรายการที่ครูบันทึก",
  appointments: "บันทึกนัดหมายนักเรียนและดูเวลาเข้า–ออกในช่วงนัด",
};

export default async function AttendancePage({ searchParams }: AttendancePageProps): Promise<React.ReactNode> {
  // Authoritative RBAC + who's looking: admins see every class; a teacher is
  // scoped to their own teaching offerings and advisory classrooms.
  const user = await requireRoles(STAFF_ROLES);
  const teacherScope = user.role === "ADMIN" ? null : user.staffId ?? "__no_staff__";

  const params = await searchParams;
  const mode = params.mode === "appointments" ? "appointments" : params.mode === "school" ? "school" : params.mode === "class" || (!params.mode && params.offering) ? "class" : "homeroom";
  const requestedDate = attendanceDate(params.date);
  const holidays = await schoolHolidayDates();
  const classroomId = typeof params.classroom === "string" ? params.classroom : "";
  const month = typeof params.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month) ? params.month : requestedDate.slice(0, 7);
  const date = mode === "appointments" && !requestedDate.startsWith(`${month}-`) ? `${month}-01` : requestedDate;

  const scopeNote =
    user.role === "ADMIN"
      ? "ผู้ดูแลระบบ — เห็นทุกห้องทุกวิชา"
      : mode === "appointments" ? "ครูผู้สอน — เห็นเฉพาะนัดหมายที่คุณสร้าง" : "ครูผู้สอน — เห็นเฉพาะวิชาและห้องที่ปรึกษาของคุณ";

  return (
    <>
      <PageHeader layout="inline" pose="schedule" title="เช็คชื่อ" subtitle={attendanceDescriptions[mode]}
        details={[{ label: "วันที่เช็กชื่อ", value: attendanceDateLabel(date) }, {
          label: "มุมมอง", value: mode === "appointments" ? "นัดหมายและวันหยุด" : mode === "school" ? "เข้า–ออกโรงเรียน" : mode === "class" ? "รายคาบ" : "ประจำห้อง",
        }]}
        actions={mode === "school" && <>
          <Button asChild variant="default" className="min-h-11">
            <Link href="/dashboard/attendance/summary"><ChartNoAxesCombined aria-hidden="true" />สรุปการเข้า–ออก</Link>
          </Button>
          {user.role === "ADMIN" && <Button asChild variant="outline" className="min-h-11">
            <Link href="/dashboard/kiosk#zkteco"><ScanLine aria-hidden="true" />จัดการเครื่องสแกน</Link>
          </Button>}
        </>}
      />

      <div className="flex flex-col gap-4">
        <div className="flex flex-col items-start gap-3 rounded-2xl border border-line bg-card p-2 shadow-school-panel sm:p-3 xl:flex-row xl:items-center xl:justify-between xl:gap-5">
          <AttendanceModeTabs mode={mode} date={date} month={month} classroomId={classroomId} />
          <span className="inline-flex items-start gap-1.5 px-2 py-1 text-xs leading-relaxed text-muted">
            <UserCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            {scopeNote}
          </span>
        </div>
        {mode === "appointments" ? (
          <AppointmentsDay date={date} month={month} holidays={holidays} user={user} />
        ) : mode === "class" ? (
          <ClassMode selectedOfferingId={typeof params.offering === "string" ? params.offering : ""} date={date} month={month} teacherScope={teacherScope} holidays={holidays} />
        ) : mode === "school" ? (
          <SchoolMode classroomId={classroomId} date={date} month={month} teacherScope={teacherScope} holidays={holidays} filter={params.filter} overviewStatus={params.status} query={params.q} />
        ) : (
          <HomeroomMode classroomId={classroomId} date={date} month={month} teacherScope={teacherScope} holidays={holidays} filter={params.filter} />
        )}
      </div>
    </>
  );
}

type OverviewProps = { date: string; month: string; teacherScope: string | null; holidays: string[] };
type RoomModeProps = OverviewProps & { classroomId: string; filter?: string };

async function HomeroomMode({ classroomId, date, month, teacherScope, holidays, filter }: RoomModeProps): Promise<React.ReactNode> {
  const [calendar, rooms, roster] = await Promise.all([
    getDailyRollCallCalendar(month, teacherScope),
    getDailyRollCallOverview(date, teacherScope),
    classroomId ? getDailyClassRoster(date, classroomId, teacherScope) : null,
  ]);
  const visibleRooms = rooms ?? [];
  const totals = visibleRooms.reduce((all, room) => {
    all.present += room.present;
    all.late += room.late;
    all.absent += room.absent;
    all.sickLeave += room.sickLeave;
    all.personalLeave += room.personalLeave;
    all.unchecked += room.unchecked;
    return all;
  }, { present: 0, late: 0, absent: 0, sickLeave: 0, personalLeave: 0, unchecked: 0 });
  const cards = visibleRooms.map((room: DailyClassSummary) => ({
    id: room.classroomId,
    title: `ห้อง ${room.classroomCode}`,
    subtitle: room.gradeLevel,
    total: room.total,
    items: homeroomDistribution(room),
    href: attendanceUrl("homeroom", date, month, { classroom: room.classroomId }),
  }));

  return (
    <>
      <AttendanceDateOverview mode="homeroom" month={month} selectedDate={date} days={calendar ?? []} holidays={holidays} distribution={homeroomDistribution(totals)} />
      <AttendanceRoomCards cards={cards} />
      {classroomId && (
        <AttendanceRosterDialog key={`homeroom:${date}:${classroomId}`} title={roster ? `รายชื่อห้อง ${roster.classroomCode}` : "ไม่พบห้องเรียน"}
          description={attendanceDateLabel(date)} overviewHref={attendanceUrl("homeroom", date, month)} returnFocusId={rosterTriggerId(classroomId)}>
          {roster ? <DailyRollCallRoster roster={roster} initialFilter={filter} /> : (
            <PromptCard title="เปิดรายชื่อไม่ได้" message="เลือกห้องที่คุณรับผิดชอบในภาคเรียนปัจจุบัน" />
          )}
        </AttendanceRosterDialog>
      )}
    </>
  );
}

async function ClassMode({ selectedOfferingId, date, month, teacherScope, holidays }: OverviewProps & { selectedOfferingId: string }): Promise<React.ReactNode> {
  const [{ days, offerings }, nextSlot, roster] = await Promise.all([
    getClassAttendanceOverview(month, date, teacherScope),
    teacherScope ? getNextTeachingSlot(date, teacherScope) : null,
    selectedOfferingId ? getRoster(selectedOfferingId, date, teacherScope) : null,
  ]);
  const nextOffering = offerings.find((offering) => offering.id === nextSlot?.courseOfferingId);
  const selected = offerings.find((offering) => offering.id === selectedOfferingId);
  const scheduled = offerings.filter(({ day }) => day.state !== "no-session");
  const unscheduled = offerings.filter(({ day }) => day.state === "no-session");
  const cards = [...scheduled, ...unscheduled].map(({ id, classroomCode, course, day }) => ({
    id,
    title: `ห้อง ${classroomCode}`,
    subtitle: course,
    total: day.total,
    note: day.state === "no-session" ? "ไม่มีคาบตามตารางในวันที่เลือก" : undefined,
    items: day.state !== "no-session" ? [
      { label: "เช็กแล้ว", value: day.checked - day.late, tone: "brand" as const },
      { label: "มาสาย", value: day.late, tone: "warning" as const },
      { label: "ยังไม่เช็ก", value: day.unchecked, tone: "slate" as const },
    ] : [],
    href: attendanceUrl("class", date, month, { offering: id }),
  }));

  return (
    <>
      <AttendanceDateOverview mode="class" month={month} selectedDate={date} days={days} holidays={holidays} />
      {nextSlot && nextOffering && (
        <Link href={attendanceUrl("class", date, month, { offering: nextOffering.id })} scroll={false} prefetch={false} className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line bg-brand-soft p-3 text-sm text-brand-ink hover:border-brand sm:p-4">
          <Clock3 className="size-5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 grow">
            <strong className="block">{nextSlot.inProgress ? "คาบปัจจุบัน" : "คาบถัดไปวันนี้"}</strong>
            <span className="mt-0.5 block break-words">{nextOffering.classroomCode} · {nextOffering.course} · {nextSlot.period.startTime}–{nextSlot.period.endTime} น.</span>
          </span>
          <span className="flex items-center gap-1.5 font-bold">เปิดเช็กชื่อ <ArrowRight className="size-4" aria-hidden="true" /></span>
        </Link>
      )}
      <AttendanceRoomCards cards={cards} title="รายวิชาแยกตามห้อง" emptyTitle="ยังไม่มีรายวิชาที่เปิดสอน" />
      {selectedOfferingId && (
        <AttendanceRosterDialog key={`class:${date}:${selectedOfferingId}`} title={selected ? `ห้อง ${selected.classroomCode} · ${selected.course}` : "ไม่พบรายวิชา"}
          description={attendanceDateLabel(date)} overviewHref={attendanceUrl("class", date, month)} returnFocusId={rosterTriggerId(selectedOfferingId)}>
          {roster && selected ? <AttendanceRoster roster={roster} /> : <PromptCard title="เปิดรายชื่อไม่ได้" message="เลือกรายวิชาที่คุณสอนในภาคเรียนปัจจุบัน" />}
        </AttendanceRosterDialog>
      )}
    </>
  );
}

async function SchoolMode({ classroomId, date, month, teacherScope, holidays, filter, overviewStatus, query }: RoomModeProps & { overviewStatus?: string; query?: string }): Promise<React.ReactNode> {
  const [rooms, calendar, setting] = await Promise.all([
    getSchoolEntryOverview(date, teacherScope),
    getSchoolEntryCalendar(month, "", teacherScope),
    getScanSetting(),
  ]);
  const today = todayInBangkok();
  const reviewDay = date <= today;
  const expectExit = date < today || (date === today && formatBangkokTime(new Date()) >= (setting.dismissalTime ?? "16:30"));
  const selected = rooms.find((room) => room.id === classroomId);
  const roster = selected ? await getSchoolEntryRoster(date, selected.id, teacherScope, true) : null;
  const preview = roster ? await getAbsencePreview(date, roster.students.map((student) => student.studentId)) : null;
  const filters = schoolEntryOverviewFilters(expectExit, overviewStatus, query);

  return (
    <>
      <SchoolEntryOverview rooms={rooms} days={calendar ?? []} date={date} month={month} today={today} holidays={holidays} expectExit={expectExit} filters={filters} />
      {teacherScope === null && (
        <Link href="/dashboard/kiosk#zkteco" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-ink underline underline-offset-4">
          ตรวจรายการจากเครื่องที่จับคู่รหัสนักเรียนไม่ได้
        </Link>
      )}
      {classroomId && (
        <AttendanceRosterDialog key={`school:${date}:${classroomId}`} title={selected ? `รายการเข้า–ออก ห้อง ${selected.code}` : "ไม่พบห้องเรียน"}
          description={attendanceDateLabel(date)} overviewHref={attendanceUrl("school", date, month, { ...(filters.status !== "all" && { status: filters.status }), ...(filters.q && { q: filters.q }) })} returnFocusId={rosterTriggerId(classroomId)}>
          {roster ? <SchoolEntryRoster roster={roster} month={month} filter={filter} overviewFilters={filters} preview={preview} canReviewRound={teacherScope === null} expectExit={expectExit} canCorrect={reviewDay} isToday={date === today} /> : (
            <PromptCard title="เปิดรายชื่อไม่ได้" message="เลือกห้องที่คุณรับผิดชอบในภาคเรียนปัจจุบัน" />
          )}
        </AttendanceRosterDialog>
      )}
    </>
  );
}

function PromptCard({ title, message }: { title: string; message: string }): React.ReactNode {
  return <MascotEmptyState pose="schedule" title={title} description={message} />;
}
