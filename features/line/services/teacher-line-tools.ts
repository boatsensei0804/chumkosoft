import "server-only";

import { getDailyClassRoster, getDailyRollCallOverview, saveDailyRollCall } from "@/features/attendance/services/daily-roll-call-service";
import { DAILY_ROLL_CALL_LABELS, DAILY_ROLL_CALL_STATUSES, type DailyRollCallStatusKey } from "@/features/attendance/types";
import { bangkokToday, validReportDate } from "@/features/leave/daily-report";
import { leaveBubble, leaveCard } from "@/features/leave/leave-card";
import type { CardAction, FlexComponent, LineFlexMessage } from "@/features/line/flex-types";
import { getAttendanceLiffConfig } from "@/features/line/services/attendance-liff-config";
import { replyLineMessage } from "@/lib/line";
import prisma from "@/lib/prisma";
import { findTeacherSlotsForDay } from "@/repositories/timetable-repository";
import { formatThaiDate } from "@/utils/thai-date";

type Teacher = { id: string; staffId: string };
type Reply = (message: LineFlexMessage | LineFlexMessage[]) => Promise<boolean>;

const pageSize = 5;
const rosterRowBudget = 26_000; // Leave space for the header and footer in LINE's 30 KB bubble.
const maxReplyMessages = 5;
const weekdays = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const;
const safeId = /^[a-zA-Z0-9_-]{1,100}$/u;
const safePage = /^\d{1,3}$/u;
const safeRosterOffset = /^\d{1,8}$/u;
const rollTitle = "เช็กชื่อประจำห้อง";

function button(label: string, step: string): CardAction {
  return { type: "postback", label, data: `teacher|${step}` };
}

const menu = button("เมนูครู", "menu");

export function isTeacherTool(step: string | undefined): boolean {
  return step === "profile" || step === "timetable" || step === "timetable-date" ||
    step === "roll" || step === "roll-room" || step === "roll-student" || step === "roll-state" || step === "roll-confirm";
}

function pagination(page: number, hasMore: boolean, path: string): CardAction[] {
  return [
    ...(page > 0 ? [button("หน้าก่อนหน้า", `${path}|${page - 1}`)] : []),
    ...(hasMore ? [button("หน้าถัดไป", `${path}|${page + 1}`)] : []),
  ];
}

function carousel(title: string, cards: ReturnType<typeof leaveBubble>[]): LineFlexMessage {
  return { type: "flex", altText: title, contents: { type: "carousel", contents: cards } };
}

function status(value: string | undefined) {
  return DAILY_ROLL_CALL_STATUSES.find((item) => item === value);
}

function statusLabel(value: DailyRollCallStatusKey | null) {
  return value ? DAILY_ROLL_CALL_LABELS[value] : "ยังไม่เช็กชื่อ";
}

async function rollCall(teacher: Teacher, reply: Reply, parts: string[], eventId?: string): Promise<boolean> {
  const [step, classroomId, studentId, choice, previous, cardDate, pageValue] = parts;
  const today = bangkokToday();
  const day = formatThaiDate(new Date(`${today}T00:00:00Z`));
  const backToRooms = button("เลือกห้อง", "roll");
  const invalid = () => reply(leaveCard(rollTitle, "เปิดรายชื่อใหม่เพื่อเช็กชื่อของวันนี้", [backToRooms, menu], "brand", "teacher"));

  if (step === "roll" && parts.length <= 2 && (classroomId === undefined || safePage.test(classroomId))) {
    const liff = getAttendanceLiffConfig();
    if (liff) return reply(leaveCard(rollTitle, "เลือกห้องและบันทึกหลายคนพร้อมกันในหน้าจอเดียว", [
      { type: "uri", label: "เปิดตารางเช็กชื่อ", uri: `https://liff.line.me/${liff.liffId}` },
    ], "brand", "teacher"));
    const page = Number(classroomId ?? 0);
    const rooms = await getDailyRollCallOverview(today, teacher.staffId) ?? [];
    const visible = rooms.slice(page * pageSize, (page + 1) * pageSize);
    const actions = [...pagination(page, (page + 1) * pageSize < rooms.length, "roll"), menu];
    if (!visible.length) return reply(leaveCard(rollTitle, `${day}\n${page ? "ไม่มีห้องในหน้านี้" : "ยังไม่มีห้องที่คุณรับผิดชอบในภาคเรียนนี้"}`, actions, "brand", "teacher"));
    return reply(carousel(rollTitle, [
      leaveBubble("เลือกห้องเช็กชื่อ", day, actions, "brand", "teacher"),
      ...visible.map((room) => leaveBubble(`ห้อง ${room.classroomCode}`, `นักเรียน ${room.total} คน`,
        [button("เปิดรายชื่อนักเรียน", `roll-room|${room.classroomId}`)], "brand", "teacher")),
    ]));
  }

  if (!classroomId || !safeId.test(classroomId)) return invalid();
  const backToStudents = (offset: string) => button("กลับรายชื่อนักเรียน", `roll-room|${classroomId}|${offset}`);
  const roster = await getDailyClassRoster(today, classroomId, teacher.staffId);
  if (!roster) return reply(leaveCard(rollTitle, "ไม่พบห้องที่คุณมีสิทธิ์เช็กชื่อ", [backToRooms], "danger", "teacher"));

  if (step === "roll-room" && parts.length <= 3 && (studentId === undefined || safeRosterOffset.test(studentId))) {
    const offset = Number(studentId ?? 0);
    const heading = `รายชื่อนักเรียนห้อง ${roster.classroomCode}`;
    const total = roster.students.length;
    if (!total) return reply(leaveCard(heading, `${day}\nยังไม่มีนักเรียนในห้องนี้`, [backToRooms], "brand", "teacher"));
    const start = offset < total ? offset : 0;
    const header: FlexComponent = {
      type: "box", layout: "horizontal", paddingAll: "8px", spacing: "sm", margin: "md", backgroundColor: "#E3F3EE",
      contents: [
        { type: "text", text: "นักเรียน / รหัส", size: "xs", weight: "bold", color: "#233C53", flex: 7, wrap: true },
        { type: "text", text: "สถานะ", size: "xs", weight: "bold", color: "#233C53", flex: 5 },
      ],
    };
    const rowFor = (student: (typeof roster.students)[number], index: number): FlexComponent => ({
      type: "box", layout: "horizontal", paddingAll: "8px", spacing: "sm", alignItems: "center",
      backgroundColor: index % 2 ? "#F4F8FC" : "#FFFFFF",
      action: button("เลือกสถานะ", `roll-student|${classroomId}|${student.studentId}|${start}|${today}`),
      contents: [
        { type: "text", text: `${student.name}\nรหัส ${student.code}`, color: "#233C53", size: "sm", flex: 7, wrap: true },
        { type: "text", text: `${statusLabel(student.status)}  ›`, color: "#154E7B", size: "xs", flex: 5, wrap: true },
      ],
    });
    const tables: LineFlexMessage[] = [];
    let cursor = start;
    while (cursor < total && tables.length < maxReplyMessages) {
      const first = cursor;
      const rows: FlexComponent[] = [];
      let rowBytes = 0;
      while (cursor < total) {
        const row = rowFor(roster.students[cursor], cursor);
        const bytes = Buffer.byteLength(JSON.stringify(row)) + 1;
        if (rows.length && rowBytes + bytes > rosterRowBudget) break;
        rows.push(row);
        rowBytes += bytes;
        cursor++;
      }
      const finalTable = cursor === total || tables.length === maxReplyMessages - 1;
      const actions = finalTable ? [
        ...(cursor < total ? [button("ดูรายชื่อที่เหลือ", `roll-room|${classroomId}|${cursor}`)] : []),
        ...(start ? [button("กลับต้นรายชื่อ", `roll-room|${classroomId}|0`)] : []),
        backToRooms,
      ] : [];
      const range = first === 0 && cursor === total ? `นักเรียนทั้งหมด ${total} คน` : `รายชื่อ ${first + 1}–${cursor} จาก ${total} คน`;
      const bubble = leaveBubble(heading, `${day}\n${range}\nแตะแถวนักเรียนเพื่อเลือกสถานะ`, actions, "brand", "teacher-requests");
      bubble.body.contents?.push(header, ...rows);
      if (finalTable && first > start) {
        bubble.footer?.contents?.unshift({
          type: "text", size: "sm", color: "#233C53", wrap: true, lineSpacing: "4px",
          text: `รายชื่อ ${first + 1}–${cursor} จากทั้งหมด ${total} คน\nเลื่อนขึ้นในแชตเพื่อดูรายชื่อก่อนหน้า ${first - start} คน`,
        });
      }
      tables.push({ type: "flex", altText: `${heading} · ${range}`, contents: bubble });
    }
    return reply(tables.length === 1 ? tables[0] : tables);
  }

  const student = roster.students.find((row) => row.studentId === studentId);
  if (!student) return reply(leaveCard(rollTitle, "ไม่พบนักเรียนในห้องที่เลือก", [backToStudents("0")], "danger", "teacher"));
  const details = `${student.name} · ห้อง ${roster.classroomCode}\n${day}\nสถานะล่าสุด ${statusLabel(student.status)}`;
  if (step === "roll-student" && (parts.length === 4 || (parts.length === 5 && previous === today)) &&
      choice && safeRosterOffset.test(choice)) {
    return reply(leaveCard("เลือกสถานะนักเรียน", details, [
      ...DAILY_ROLL_CALL_STATUSES.map((option) => button(DAILY_ROLL_CALL_LABELS[option], `roll-state|${classroomId}|${studentId}|${option}|${choice}`)),
      backToStudents(choice),
    ], "brand", "teacher"));
  }

  const selected = status(choice);
  if (!selected) return invalid();
  if (step === "roll-state" && (parts.length === 5 || (parts.length === 6 && cardDate === today)) &&
      previous && safeRosterOffset.test(previous)) {
    return reply(leaveCard("ยืนยันการเช็กชื่อ", `${details}\nสถานะที่จะบันทึก ${statusLabel(selected)}`, [
      button("ยืนยันบันทึก", `roll-confirm|${classroomId}|${studentId}|${selected}|${student.status ?? "NONE"}|${today}|${previous}`),
      button("เปลี่ยนสถานะ", `roll-student|${classroomId}|${studentId}|${previous}`),
      backToStudents(previous),
    ], selected === "ABSENT" ? "danger" : "brand", "teacher"));
  }

  const expected = previous === "NONE" ? null : status(previous);
  if (step !== "roll-confirm" || parts.length !== 7 || expected === undefined || cardDate !== today ||
      !pageValue || !safeRosterOffset.test(pageValue) || !eventId) return invalid();
  const result = await saveDailyRollCall(teacher.id, today, classroomId, [{ studentId: student.studentId, status: selected }],
    teacher.staffId, { expectedStatus: expected, eventId });
  return reply(leaveCard(result.ok ? "บันทึกเช็กชื่อแล้ว" : "บันทึกไม่สำเร็จ",
    `${student.name} · ห้อง ${roster.classroomCode}\n${result.message}`, [backToStudents(pageValue), menu],
    result.ok ? "success" : "danger", "teacher"));
}

async function timetable(teacher: Teacher, reply: Reply, parts: string[], selectedDate?: string) {
  const [step, value, pageValue] = parts;
  const today = bangkokToday();
  const date = step === "timetable-date" ? selectedDate : value ?? today;
  if (!date || !validReportDate(date) || parts.length > 3 || !safePage.test(pageValue ?? "0")) {
    return reply(leaveCard("ตารางสอน", "กรุณาเลือกวันที่ใหม่", [button("ตารางสอนวันนี้", "timetable")], "brand", "teacher"));
  }
  const page = Number(pageValue ?? 0);
  const day = new Date(`${date}T00:00:00Z`);
  const slots = await findTeacherSlotsForDay(teacher.staffId, weekdays[day.getUTCDay()], day);
  const visible = slots.slice(page * pageSize, (page + 1) * pageSize);
  const actions: CardAction[] = [
    ...pagination(page, (page + 1) * pageSize < slots.length, `timetable|${date}`),
    { type: "datetimepicker", mode: "date", label: "เลือกวันที่", data: "teacher|timetable-date", initial: date },
    menu,
  ];
  const label = formatThaiDate(day);
  if (!visible.length) return reply(leaveCard("ตารางสอน", `${label}\n${page ? "ไม่มีคาบเรียนในหน้านี้" : "ไม่พบคาบสอนตามตารางภาคเรียนปัจจุบัน"}`, actions, "brand", "teacher"));
  return reply(carousel(`ตารางสอน · ${label}`, [
    leaveBubble("ตารางสอน", label, actions, "brand", "teacher"),
    ...visible.map((slot) => leaveBubble(slot.courseOffering.course.name,
      `${slot.period.startTime}–${slot.period.endTime} น.\nชั้นเรียน ${slot.classroom.code}\nห้องสอน ${slot.room.name || slot.room.code}`,
      [], "brand", "date")),
  ]));
}

async function profile(teacher: Teacher, reply: Reply) {
  const [staff, advisory, setting] = await Promise.all([
    prisma.staff.findFirst({ where: { id: teacher.staffId, isDeleted: false }, select: { firstName: true, lastName: true } }),
    prisma.classroomAdvisor.findMany({
      where: { staffId: teacher.staffId, classroom: { isDeleted: false, academicYear: { isActive: true, isDeleted: false } } },
      select: { classroom: { select: { code: true } } }, orderBy: { classroom: { code: "asc" } },
    }),
    prisma.advisorDigestSetting.findUnique({ where: { id: 1 }, select: { sendTime: true } }),
  ]);
  const classrooms = advisory.map((record) => record.classroom.code).join(", ");
  const details = [staff && `${staff.firstName} ${staff.lastName}`, "เชื่อม LINE แล้ว", classrooms
    ? `ห้องที่ปรึกษา ${classrooms}\nเวลาส่งสรุป ${setting?.sendTime ?? "09:00"} น. จันทร์–ศุกร์`
    : "ยังไม่มีห้องที่ปรึกษา"].filter(Boolean).join("\n");
  return reply(leaveCard("LINE ของฉัน", details, [menu], "success", "teacher"));
}

export async function replyTeacherTools(teacher: Teacher, replyToken: string, parts: string[], context: { date?: string; eventId?: string } = {}) {
  const reply: Reply = (message) => replyLineMessage(replyToken, message);
  if (parts[0] === "profile" && parts.length === 1) return profile(teacher, reply);
  if (parts[0] === "timetable" || parts[0] === "timetable-date") return timetable(teacher, reply, parts, context.date);
  return rollCall(teacher, reply, parts, context.eventId);
}
