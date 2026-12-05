"use client";

import Script from "next/script";
import { useRef, useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  type DailyClassRoster, type DailyRollCallStatusKey,
} from "@/features/attendance/types";

type Room = { classroomId: string; classroomCode: string; total: number };
type Change = { studentId: string; status: DailyRollCallStatusKey; expectedStatus: DailyRollCallStatusKey | null };
type LiffSdk = {
  init(options: { liffId: string }): Promise<void>;
  getIDToken(): string | null;
};

const selectStyle = "min-h-11 w-full rounded-lg border border-line bg-card px-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-60";
const dateFormat = new Intl.DateTimeFormat("th-TH", { dateStyle: "long", timeZone: "UTC" });
const statusColumns = [
  { status: "PRESENT", label: "มา", selected: "peer-checked:border-success peer-checked:bg-success-soft peer-checked:text-success" },
  { status: "PERSONAL_LEAVE", label: "ลากิจ", selected: "peer-checked:border-brand peer-checked:bg-brand-softer peer-checked:text-brand-ink" },
  { status: "SICK_LEAVE", label: "ลาป่วย", selected: "peer-checked:border-brand peer-checked:bg-brand-soft peer-checked:text-brand-ink" },
  { status: "ABSENT", label: "ขาด", selected: "peer-checked:border-danger peer-checked:bg-danger-soft peer-checked:text-danger" },
  { status: "LATE", label: "สาย", selected: "peer-checked:border-warning peer-checked:bg-warning-soft peer-checked:text-warning" },
] as const satisfies readonly { status: DailyRollCallStatusKey; label: string; selected: string }[];

export function LineAttendance({ liffId }: { liffId?: string }) {
  const sdk = useRef<LiffSdk | null>(null);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [roster, setRoster] = useState<DailyClassRoster | null>(null);
  const [busy, setBusy] = useState(Boolean(liffId));
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(liffId ? "" : "ยังไม่ได้เปิดใช้งานหน้าเช็กชื่อใน LINE");

  async function request<T>(body: object): Promise<T> {
    const token = sdk.current?.getIDToken();
    if (!token) throw new Error("กรุณาเปิดหน้าเช็กชื่อจากเมนูครูใน LINE");
    const response = await fetch("/api/line/attendance", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message ?? "โหลดข้อมูลไม่สำเร็จ กรุณาลองอีกครั้ง");
    return result;
  }

  function report(problem: unknown) {
    setError(problem instanceof Error && !(problem instanceof TypeError) && !(problem instanceof DOMException)
      ? problem.message : "ติดต่อระบบเช็กชื่อไม่ได้ กรุณาลองอีกครั้ง");
  }

  async function loadRoom(classroomId: string) {
    if (!classroomId) {
      setRoster(null);
      return;
    }
    const result = await request<{ roster: DailyClassRoster }>({ action: "roster", classroomId });
    setRoster(result.roster);
  }

  async function start() {
    if (!liffId) return;
    setBusy(true);
    setReady(false);
    setError("");
    try {
      const client = (window as Window & { liff?: LiffSdk }).liff;
      if (!client) throw new Error("โหลด LINE ไม่สำเร็จ กรุณาเปิดหน้าใหม่");
      await client.init({ liffId });
      sdk.current = client;
      const result = await request<{ rooms: Room[] }>({ action: "rooms" });
      setRooms(result.rooms);
      setReady(true);
      if (result.rooms.length === 1) await loadRoom(result.rooms[0].classroomId);
    } catch (problem) {
      report(problem);
    } finally {
      setBusy(false);
    }
  }

  async function chooseRoom(id: string) {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await loadRoom(id);
      return true;
    } catch (problem) {
      report(problem);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function save(changes: Change[]) {
    if (!roster || !changes.length) return false;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await request({ action: "save", classroomId: roster.classroomId, date: roster.date, entries: changes });
      const saved = new Map(changes.map(({ studentId, status }) => [studentId, status]));
      setRoster({ ...roster, students: roster.students.map((student) => ({
        ...student, status: saved.get(student.studentId) ?? student.status,
      })) });
      setMessage(`บันทึกแล้ว ${changes.length} คน`);
      return true;
    } catch (problem) {
      report(problem);
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto min-h-dvh max-w-3xl px-3 py-5 text-ink sm:px-6 sm:py-8">
      {liffId && <Script src="https://static.line-scdn.net/liff/edge/2/sdk.js" onReady={() => void start()} onError={() => {
        setError("โหลด LINE ไม่สำเร็จ กรุณาปิดแล้วเปิดหน้าใหม่");
        setBusy(false);
      }} />}
      <header className="mb-4 border-b-2 border-brand pb-4">
        <h1 className="text-2xl font-semibold text-ink-strong">เช็กชื่อประจำห้อง</h1>
      </header>
      {!ready && busy && <p role="status" className="text-sm text-muted">กำลังเชื่อมต่อบัญชี LINE…</p>}
      {error && !roster && <p role="alert" className="mb-3 rounded-lg border border-danger bg-danger-soft p-3 text-sm text-danger">{error}</p>}
      {liffId && !ready && error && <Button variant="outline" onClick={() => void start()}>ลองอีกครั้ง</Button>}
      {ready && rooms.length === 0 && <p className="text-sm text-muted">ยังไม่มีห้องที่คุณรับผิดชอบในภาคเรียนนี้</p>}
      {ready && rooms.length > 0 && <RosterEditor key={roster?.classroomId ?? "rooms"}
        rooms={rooms} roster={roster} busy={busy} message={message} error={error} onChooseRoom={chooseRoom} onSave={save} />}
    </main>
  );
}

function RosterEditor({ rooms, roster, busy, message, error, onChooseRoom, onSave }: {
  rooms: Room[];
  roster: DailyClassRoster | null;
  busy: boolean;
  message: string;
  error: string;
  onChooseRoom: (id: string) => Promise<boolean>;
  onSave: (updates: Change[]) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<Record<string, DailyRollCallStatusKey>>({});
  const changes = roster?.students.flatMap((student) => {
    const status = draft[student.studentId];
    return status && status !== student.status ? [{ studentId: student.studentId, status, expectedStatus: student.status }] : [];
  }) ?? [];

  function load(id: string) {
    if (changes.length && !window.confirm("ละทิ้งสถานะที่ยังไม่ได้บันทึกหรือไม่")) return;
    void onChooseRoom(id).then((loaded) => { if (loaded) setDraft({}); });
  }

  function setStatus(studentId: string, status: DailyRollCallStatusKey | null, saved: DailyRollCallStatusKey | null) {
    setDraft((current) => {
      const next = { ...current };
      if (status && status !== saved) next[studentId] = status;
      else delete next[studentId];
      return next;
    });
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <label className="min-w-38 flex-1 text-sm font-medium text-ink-strong">
          ห้องเรียน
          <select className={`${selectStyle} mt-1 block`} disabled={busy} value={roster?.classroomId ?? ""}
            onChange={(event) => load(event.target.value)}>
            <option value="">เลือกห้อง</option>
            {rooms.map((room) => <option key={room.classroomId} value={room.classroomId}>
              {room.classroomCode} · {room.total} คน
            </option>)}
          </select>
        </label>
        {roster && <Button type="button" variant="outline" disabled={busy} onClick={() => load(roster.classroomId)}>โหลดรายชื่อใหม่</Button>}
      </div>
      {busy && !roster && <p role="status" className="text-sm text-muted">กำลังโหลดรายชื่อ…</p>}
      {roster && (
        <form onSubmit={(event) => {
          event.preventDefault();
          if (!busy && changes.length) void onSave(changes).then((saved) => { if (saved) setDraft({}); });
        }}>
          <div className="rounded-xl border border-line bg-card">
            <p className="rounded-t-xl bg-school-panel-tint px-3 py-2.5 text-sm text-muted">
              {dateFormat.format(new Date(`${roster.date}T00:00:00Z`))} · นักเรียน {roster.students.length} คน
            </p>
            {roster.students.length === 0 ? <p className="px-3 py-6 text-sm text-muted">ห้องนี้ยังไม่มีรายชื่อ</p> : (
              <table className="w-full table-fixed text-start text-sm">
                <caption className="sr-only">เลือกสถานะเช็กชื่อของนักเรียนแต่ละคน</caption>
                <thead className="sticky top-0 z-[1] bg-school-panel-tint text-ink-strong">
                  <tr>
                    <th scope="col" className="border-y border-line px-2 py-2 text-start sm:px-3">นักเรียน</th>
                    {statusColumns.map(({ status, label }) => (
                      <th key={status} scope="col" className="w-11 border-y border-line px-0.5 py-2 text-center text-xs font-semibold sm:w-20 sm:text-sm">{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {roster.students.map((student) => {
                    const picked = draft[student.studentId] ?? student.status;
                    return (
                      <tr key={student.studentId} className="border-b border-line last:border-b-0 even:bg-surface/70">
                        <th scope="row" className="px-2 py-2 text-start text-xs leading-snug font-medium wrap-anywhere sm:px-3 sm:text-sm">
                          {student.name}<span className="mt-0.5 block text-xs font-normal text-muted">รหัส {student.code}</span>
                          {!picked && <span className="mt-0.5 block text-xs font-normal text-muted">ยังไม่เช็กชื่อ</span>}
                          {draft[student.studentId] && <button type="button" disabled={busy}
                            className="min-h-8 rounded text-xs font-medium text-brand-ink underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-brand"
                            onClick={() => setStatus(student.studentId, null, student.status)}>คืนค่า</button>}
                        </th>
                        {statusColumns.map(({ status, label, selected }) => (
                          <td key={status} className="p-0 align-middle">
                            <label className="relative grid min-h-11 place-items-center">
                              <input type="radio" name={`attendance-${student.studentId}`} value={status} checked={picked === status}
                                aria-label={`${label} · ${student.name} รหัส ${student.code}`} disabled={busy}
                                onChange={() => setStatus(student.studentId, status, student.status)}
                                className="peer absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-default" />
                              <span aria-hidden="true" className={`grid size-6 place-items-center rounded-full border border-line-strong bg-card text-transparent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand peer-disabled:opacity-70 ${selected}`}>
                                <Check className="size-4" strokeWidth={2.5} />
                              </span>
                            </label>
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
          <footer className="sticky bottom-0 z-10 mt-3 flex items-center justify-between gap-2 rounded-t-xl border border-line bg-card p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {error ? <p role="alert" className="text-sm text-danger">{error}</p> :
              <p role="status" className="text-sm text-muted">{changes.length ? `แก้ไข ${changes.length} คน` : message || "ยังไม่มีการแก้ไข"}</p>}
            <Button type="submit" disabled={busy || changes.length === 0}>{busy ? "กำลังทำรายการ…" : "บันทึกทั้งหมด"}</Button>
          </footer>
        </form>
      )}
    </>
  );
}
