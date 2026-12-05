"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, ClipboardList, LogOut, RefreshCw, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { checkInAction, checkOutAction, correctSchoolEntryAction } from "@/features/attendance/school-entry-actions";
import type { SchoolEntryRoster as Roster, SchoolEntryState, SchoolEntryStudent } from "@/features/attendance/types";
import { idleAction } from "@/types/form";
import type { AbsencePreview } from "@/features/behavior/services/absence-service";

const STATE_META: Record<SchoolEntryState, { label: string; className: string }> = {
  ABSENT: { label: "ยังไม่พบรายการเข้า", className: "bg-surface-sunken text-muted" },
  IN: { label: "อยู่ในโรงเรียน", className: "bg-success-soft text-[oklch(0.42_0.1_152)]" },
  OUT: { label: "กลับแล้ว", className: "bg-brand-soft text-brand-ink" },
};

const METHOD_LABELS = { FACE: "สแกนใบหน้า", MANUAL: "เจ้าหน้าที่บันทึก", QR: "QR", CARD: "บัตร" } as const;

export default function SchoolEntryRoster({ roster, month, filter, overviewFilters, preview, canReviewRound, expectExit, canCorrect, isToday }: {
  roster: Roster;
  month: string;
  filter?: string;
  overviewFilters: { status: string; q: string };
  preview: AbsencePreview | null;
  canReviewRound: boolean;
  expectExit: boolean;
  canCorrect: boolean;
  isToday: boolean;
}): React.ReactNode {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [isRefreshing, startRefresh] = useTransition();
  const activePreview = preview && preview.status !== "completed" ? preview : null;
  const candidateIds = new Set(activePreview?.candidateIds);
  const awaiting = roster.students.filter((student) => !student.checkInAt).length;
  const needsReview = (student: SchoolEntryStudent) => !student.checkInAt || (expectExit && !student.checkOutAt);
  const filters = [
    ...(canCorrect ? [{ key: "exceptions", label: "ต้องตรวจ", count: roster.students.filter(needsReview).length }] : []),
    { key: "all", label: "ทั้งหมด", count: roster.students.length },
    { key: "review", label: "ยังไม่มีบันทึกเข้า", count: awaiting },
    { key: "on-time", label: "ตรงเวลา", count: roster.students.filter((student) => student.checkInAt && !student.isLate).length },
    { key: "late", label: "มาสาย", count: roster.students.filter((student) => student.checkInAt && student.isLate).length },
    ...(expectExit ? [{ key: "missing-exit", label: "ยังไม่มีเวลาออก", count: roster.students.filter((student) => student.checkInAt && !student.checkOutAt).length }] : []),
    { key: "arrived", label: "มาแล้ว", count: roster.students.length - awaiting },
    { key: "face", label: "สแกนใบหน้า", count: roster.students.filter((student) => student.checkInMethod === "FACE").length },
    ...(activePreview ? [{ key: "deduction", label: "อาจถูกหักคะแนน", count: candidateIds.size }] : []),
  ];
  const selectedFilter = filters.some(({ key }) => key === filter) ? filter : "all";
  const keyword = query.trim().toLowerCase();
  const visible = roster.students.filter((student) =>
    (selectedFilter !== "exceptions" || needsReview(student)) &&
    (selectedFilter !== "review" || !student.checkInAt) &&
    (selectedFilter !== "on-time" || (student.checkInAt && !student.isLate)) &&
    (selectedFilter !== "late" || (student.checkInAt && student.isLate)) &&
    (selectedFilter !== "missing-exit" || (student.checkInAt && !student.checkOutAt)) &&
    (selectedFilter !== "arrived" || student.checkInAt !== null) &&
    (selectedFilter !== "face" || student.checkInMethod === "FACE") &&
    (selectedFilter !== "deduction" || candidateIds.has(student.studentId)) &&
    `${student.name} ${student.code} ${student.classroomCode}`.toLowerCase().includes(keyword),
  );
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [, startAction] = useTransition();

  function run(studentId: string, action: (id: string, date: string) => Promise<{ ok: boolean; message?: string }>): void {
    setPendingId(studentId);
    startAction(async () => {
      const result = await action(studentId, roster.date);
      if (result.ok) {
        toast.success(result.message ?? "บันทึกแล้ว");
        router.refresh();
      } else {
        toast.error(result.message ?? "ไม่สำเร็จ");
      }
      setPendingId(null);
    });
  }

  if (roster.students.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-card px-6 py-16 text-center">
        <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-faint" aria-hidden="true">
          <Users className="size-6" />
        </span>
        <p className="text-[15px] font-semibold text-ink-strong">ไม่มีนักเรียนให้แสดง</p>
        <p className="text-[13.5px] text-muted">ยังไม่มีนักเรียนลงทะเบียนในภาคเรียนปัจจุบัน หรือในชั้นเรียนที่เลือก</p>
      </div>
    );
  }

  return (
    <section id="school-entry-roster" aria-labelledby="school-entry-roster-heading" className="flex scroll-mt-24 flex-col gap-3">
      <div className="rounded-2xl border border-line bg-card p-4 sm:p-5">
        <h2 id="school-entry-roster-heading" className="flex items-center gap-2 text-lg font-bold text-ink-strong">
          <ClipboardList className="size-5 text-brand-ink" aria-hidden="true" /> ตรวจการเข้าโรงเรียน
        </h2>
        <nav aria-label="กรองรายชื่อนักเรียน" className="mt-3 flex flex-wrap gap-2">
          {filters.map(({ key, label, count }) => {
            const params = new URLSearchParams({ mode: "school", date: roster.date, month });
            if (roster.classroomId) params.set("classroom", roster.classroomId);
            if (overviewFilters.status !== "all") params.set("status", overviewFilters.status);
            if (overviewFilters.q) params.set("q", overviewFilters.q);
            if (key !== "all") params.set("filter", key);
            return (
              <Link key={key} href={`/dashboard/attendance?${params}`} replace prefetch={false} scroll={false}
                aria-current={selectedFilter === key ? "true" : undefined}
                className={cn("inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand", selectedFilter === key ? "border-brand bg-brand-soft text-brand-ink" : "border-line text-ink hover:bg-surface-sunken")}
              >
                {label} <span className="tabular">{count}</span>
              </Link>
            );
          })}
        </nav>
        <div className="mt-3 space-y-1 text-sm text-muted">
          {preview?.status === "completed" && <p>ปิดรอบหักคะแนนของวันที่เลือกแล้ว</p>}
          {activePreview && (
            <>
              <p><strong className="text-ink-strong">{activePreview.status === "held" ? "รอบนี้รอตรวจสอบ" : `ตัดรอบ ${activePreview.cutoffTime} น.`}</strong> · คาดว่าจะหัก {activePreview.points} คะแนนต่อคน หากสถานะยังเหมือนเดิมเมื่อปิดรอบ</p>
              {!activePreview.hasScanners && <p>ยังไม่มีเครื่องสแกนพร้อมให้ตรวจสอบ</p>}
              {activePreview.scannerNames.length > 0 && <p className="break-words">เครื่องที่ต้องตรวจการเชื่อมต่อหรือการซิงก์ · {activePreview.scannerNames.join(", ")}</p>}
              {canReviewRound && activePreview.status === "held" && (
                <Link href="/dashboard/behavior#absence-rule-heading" className="inline-flex min-h-11 items-center font-semibold text-brand-ink underline underline-offset-4">เปิดหน้าตรวจรอบหักคะแนน</Link>
              )}
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <label className="flex w-full flex-col gap-1 text-sm font-medium text-ink-strong sm:max-w-sm">
          ค้นหาผลเข้า–ออกโรงเรียน
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ชื่อ รหัสนักเรียน หรือห้อง" className="min-h-11 w-full rounded-xl border border-line bg-card px-3" />
        </label>
        <Button type="button" variant="outline" className="min-h-11 sm:ml-auto" disabled={isRefreshing || pendingId !== null} onClick={() => startRefresh(() => router.refresh())}>
          <RefreshCw className="size-4" /> {isRefreshing ? "กำลังอัปเดต…" : "อัปเดตผลสแกน"}
        </Button>
      </div>
      <div className="overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
        <ul className="flex flex-col">
          {visible.map((s) => (
            <EntryRow key={s.studentId} student={s} date={roster.date} canCorrect={canCorrect} isToday={isToday} missingExit={expectExit && Boolean(s.checkInAt) && !s.checkOutAt} pending={pendingId === s.studentId} mayLosePoints={candidateIds.has(s.studentId)} onCheckIn={() => run(s.studentId, checkInAction)} onCheckOut={() => run(s.studentId, checkOutAction)} />
          ))}
        </ul>
        {!visible.length && <p className="p-4 text-sm text-muted">{!keyword && selectedFilter === "exceptions" ? "ไม่มีรายการต้องตรวจในห้องนี้" : !keyword && selectedFilter === "review" ? "นักเรียนทุกคนมีบันทึกเข้าแล้ว" : !keyword && selectedFilter === "deduction" ? "ขณะนี้ไม่มีนักเรียนที่เข้าเกณฑ์หักคะแนน" : "ไม่พบรายการที่ตรงกับตัวกรอง"}</p>}
      </div>
    </section>
  );
}

function EntryRow({
  student,
  date,
  canCorrect,
  isToday,
  missingExit,
  pending,
  mayLosePoints,
  onCheckIn,
  onCheckOut,
}: {
  student: SchoolEntryStudent;
  date: string;
  canCorrect: boolean;
  isToday: boolean;
  missingExit: boolean;
  pending: boolean;
  mayLosePoints: boolean;
  onCheckIn: () => void;
  onCheckOut: () => void;
}): React.ReactNode {
  const meta = missingExit ? { label: "ยังไม่พบเวลาออก", className: "bg-warning-soft text-warning" } : STATE_META[student.state];
  return (
    <li className="border-b border-line px-4 py-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-3">
        <Avatar className="size-[34px]">
          <AvatarFallback className="bg-brand-soft text-[13px] font-semibold text-brand-ink">{student.name.charAt(0)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <Link href={`/dashboard/students/${student.studentId}`} className="block w-fit text-[14px] font-semibold text-brand-ink hover:underline">
            {student.name}
          </Link>
          <p className="tabular text-[12px] text-muted">
            รหัส {student.code} · {student.classroomCode}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-[12px] font-semibold", meta.className)}>{meta.label}</span>
        {mayLosePoints && <span className="rounded-full bg-warning-soft px-2.5 py-1 text-xs font-semibold text-ink-strong">อาจถูกหักคะแนน</span>}
        {student.isLate && student.state !== "ABSENT" && (
          <span className="inline-flex items-center rounded-full bg-warning-soft px-2 py-0.5 text-[11.5px] font-semibold text-[oklch(0.5_0.12_55)]">มาสาย</span>
        )}
        {(student.checkInAt || student.checkOutAt) && (
          <span className="tabular text-[12.5px] text-muted">
            {[
              student.checkInAt && `เข้า ${student.checkInAt}`,
              student.checkOutAt && `ออก ${student.checkOutAt}`,
              student.checkInMethod && METHOD_LABELS[student.checkInMethod],
            ].filter(Boolean).join(" · ")}
          </span>
        )}

        {isToday && student.state === "ABSENT" && (
          <Button size="sm" className="min-h-10" disabled={pending} onClick={onCheckIn}>
            <Check className="size-4" /> บันทึกเข้า
          </Button>
        )}
        {isToday && student.state === "IN" && (
          <Button size="sm" variant="outline" className="min-h-10" disabled={pending} onClick={onCheckOut}>
            <LogOut className="size-4" /> บันทึกออก
          </Button>
        )}
      </div>
      </div>
      {canCorrect && <CorrectionForm key={student.revision ?? ""} student={student} date={date} />}
      {Boolean(student.corrections?.length) && (
        <details className="mt-1">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-brand-ink">ประวัติแก้เวลา ({student.corrections?.length})</summary>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface px-4">
            {student.corrections?.map(log => (
              <li key={log.id} className="space-y-1 py-3 text-sm">
                <p className="font-semibold text-ink-strong">{log.actor} <span className="font-normal text-muted">· {log.at}</span></p>
                <p className="tabular-nums text-muted">เดิม {log.before} → แก้เป็น {log.after}</p>
                <p className="wrap-anywhere">เหตุผล {log.reason}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

function CorrectionForm({ student, date }: { student: SchoolEntryStudent; date: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setMessage("");
    start(async () => {
      try {
        const result = await correctSchoolEntryAction(idleAction, form);
        if (result.ok) {
          toast.success(result.message ?? "บันทึกแล้ว");
          setOpen(false);
          router.refresh();
        } else {
          setMessage(result.message ?? "แก้ไขเวลาไม่สำเร็จ");
        }
      } catch {
        setMessage("แก้ไขเวลาไม่สำเร็จ กรุณาอัปเดตผลสแกนแล้วลองอีกครั้ง");
      }
    });
  }

  return (
    <>
      <Button type="button" variant="ghost" className="mt-1 min-h-11 text-brand-ink" aria-expanded={open}
        disabled={pending} onClick={() => setOpen(!open)}>
        {open ? "ปิดฟอร์มแก้เวลา" : "แก้เวลาเข้า–ออก"}
      </Button>
      {open && (
        <form onSubmit={submit} className="mt-2 rounded-xl border border-line bg-surface p-4" aria-label={`แก้เวลาเข้า–ออกของ ${student.name}`}>
          <input type="hidden" name="studentId" value={student.studentId} />
          <input type="hidden" name="date" value={date} />
          <input type="hidden" name="revision" value={student.revision ?? ""} />
          <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-semibold">เวลาเข้า
              <input type="time" name="checkIn" required defaultValue={student.checkInAt ?? ""} className="min-h-11 rounded-lg border border-line bg-card px-3" />
            </label>
            <label className="grid gap-1 text-sm font-semibold">เวลาออก
              <input type="time" name="checkOut" defaultValue={student.checkOutAt ?? ""} className="min-h-11 rounded-lg border border-line bg-card px-3" />
            </label>
            <label className="grid gap-1 text-sm font-semibold sm:col-span-2">เหตุผลที่แก้ไข
              <textarea name="reason" required maxLength={300} rows={2} className="rounded-lg border border-line bg-card p-3" />
            </label>
          </fieldset>
          <p className="mt-2 text-xs text-muted">ใช้เวลาไทย การแก้เวลาเข้าอาจเปลี่ยนสถานะมาสายและคะแนนตามกติกาโรงเรียน</p>
          {message && <p role="alert" className="mt-2 text-sm text-danger">{message}</p>}
          <Button type="submit" className="mt-3 min-h-11" disabled={pending}>{pending ? "กำลังบันทึก…" : "บันทึกการแก้เวลา"}</Button>
        </form>
      )}
    </>
  );
}
