"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { idleAction } from "@/types/form";
import { createStudentAppointmentAction, setSchoolHolidayAction } from "../appointment-actions";

export function SchoolHolidayButton({ date, holiday }: { date: string; holiday: boolean }) {
  const [result, submit, pending] = useActionState(setSchoolHolidayAction, idleAction);
  return (
    <form action={submit} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="command" value={holiday ? "remove" : "add"} />
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? "กำลังบันทึก…" : holiday ? "นำออกจากวันหยุด" : "กำหนดเป็นวันหยุด"}
      </Button>
      {result.message && <p role={result.ok ? "status" : "alert"} className="text-sm">{result.message}</p>}
    </form>
  );
}

type StudentChoice = { id: string; code: string; classroom: string; name: string };

export function StudentAppointmentForm({ date, roster }: { date: string; roster: StudentChoice[] }) {
  const [result, submit, pending] = useActionState(createStudentAppointmentAction, idleAction);
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [room, setRoom] = useState("");
  const classrooms = [...new Set(roster.map(({ classroom }) => classroom))];
  const keyword = query.trim().toLocaleLowerCase("th");
  const visible = roster.filter((student) => (!room || student.classroom === room)
    && (!keyword || `${student.name} ${student.code}`.toLocaleLowerCase("th").includes(keyword)));
  return (
    <form action={submit} className="space-y-4">
      <input type="hidden" name="date" value={date} />
      {selected.map((id) => <input key={id} type="hidden" name="studentId" value={id} />)}
      <fieldset className="space-y-4" disabled={pending}>
        <label className="block space-y-1.5 text-sm font-medium">
          หัวข้อนัดหมาย
          <Input name="title" required maxLength={120} placeholder="เช่น ซ้อมการแสดง หรือช่วยเตรียมงานโรงเรียน" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1.5 text-sm font-medium">เริ่ม <Input type="time" name="startTime" required /></label>
          <label className="block space-y-1.5 text-sm font-medium">สิ้นสุด <Input type="time" name="endTime" required /></label>
        </div>
        <details className="rounded-xl border border-line p-3">
          <summary className="cursor-pointer text-sm font-semibold">เลือกรายชื่อ · {selected.length} คน</summary>
          <p className="mt-2 text-xs text-muted">ถ้าไม่เลือก ระบบจะแสดงเฉพาะคนที่สแกนมาในช่วงนัด</p>
          <div className="my-2 grid gap-2 sm:grid-cols-2">
            <select value={room} onChange={(event) => setRoom(event.target.value)} aria-label="กรองตามห้องเรียน" className="min-h-10 rounded-md border border-line bg-card px-2 text-sm">
              <option value="">ทุกห้องที่รับผิดชอบ</option>
              {classrooms.map((code) => <option key={code} value={code}>{code}</option>)}
            </select>
            <Input type="search" aria-label="ค้นหานักเรียน" placeholder="ค้นหาชื่อหรือรหัส" value={query} onChange={(event) => setQuery(event.target.value)} />
          </div>
          <div className="max-h-56 overflow-y-auto">
            {visible.length ? visible.map((student) => (
              <label key={student.id} className="flex min-h-10 cursor-pointer items-center gap-2 border-b border-line/60 px-1 text-sm last:border-0">
                <input type="checkbox" checked={selected.includes(student.id)}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    setSelected((ids) => checked ? [...ids, student.id] : ids.filter((id) => id !== student.id));
                  }} />
                <span>{student.name} <span className="text-muted">· {student.classroom} · {student.code}</span></span>
              </label>
            )) : <p className="py-3 text-sm text-muted">ไม่พบนักเรียน</p>}
          </div>
          {selected.length > 0 && <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={() => setSelected([])}>ล้างรายชื่อที่เลือก</Button>}
        </details>
      </fieldset>
      <Button type="submit" disabled={pending}>{pending ? "กำลังบันทึก…" : "สร้างนัดหมาย"}</Button>
      {result.message && <p role={result.ok ? "status" : "alert"} className="text-sm">{result.message}</p>}
    </form>
  );
}
