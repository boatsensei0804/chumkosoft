import "server-only";

import { getSchoolEntryRoster } from "@/features/attendance/services/school-entry-service";
import { getDailyRollCallOverview } from "@/features/attendance/services/daily-roll-call-service";
import { BEHAVIOR_REVIEW_THRESHOLD, behaviorScore } from "@/features/behavior/behavior-score";
import { getBehaviorScores } from "@/features/behavior/services/behavior-scores";
import { leaveCard, leaveBubble } from "@/features/leave/leave-card";
import { bangkokToday, validReportDate } from "@/features/leave/daily-report";
import { createTeacherLateRequest } from "@/features/leave/services/teacher-late-request";
import { requestTitle } from "@/features/leave/request-kind";
import { reviewLeaveRequest } from "@/features/leave/services/leave-review-service";
import type { CardAction, LineFlexMessage } from "@/features/line/flex-types";
import { isTeacherTool, replyTeacherTools } from "@/features/line/services/teacher-line-tools";
import { replyTeacherLateChoices } from "@/features/line/services/teacher-line-late-choices";
import { replyLineMessage } from "@/lib/line";
import prisma from "@/lib/prisma";

const PAGE_SIZE = 5;
const safeId = /^[a-zA-Z0-9_-]{1,100}$/u;
const dateLabel = new Intl.DateTimeFormat("th-TH", { dateStyle: "long", timeZone: "UTC" });
const rejectReasons = {
  details: "ข้อมูลในคำขอไม่ครบ กรุณาติดต่อครูที่ปรึกษา",
  schedule: "วันหรือเวลาไม่ตรงกับข้อมูลที่ตรวจสอบ กรุณาติดต่อครูที่ปรึกษา",
} as const;

function button(label: string, data: string) {
  return { type: "postback" as const, label, data: `teacher|${data}` };
}

function teacherScope(staffId: string) {
  return {
    isDeleted: false,
    term: { isActive: true, isDeleted: false, academicYear: { isActive: true, isDeleted: false } },
    classroom: { isDeleted: false, advisors: { some: { staffId } } },
    student: { isDeleted: false },
  };
}

const submitForStudent = button("ยื่นขอมาสายแทน", "late-list");
const menuButton = button("เมนูครู", "menu");
const recordLabels = { leave: "รายชื่อแจ้งลา", late: "รายชื่อขอมาสาย", absent: "รายชื่อขาดเรียน", gate: "เวลาเข้า–ออกโรงเรียน" } as const;
type RecordKind = keyof typeof recordLabels;

function isRecordKind(value?: string): value is RecordKind {
  return value === "leave" || value === "late" || value === "absent" || value === "gate";
}

function recordsMenu(): LineFlexMessage {
  return {
    type: "flex",
    altText: "เมนูครู · ข้อมูลห้องเรียนและคำขอลา / มาสาย",
    contents: {
      type: "carousel",
      contents: [
        leaveBubble("ข้อมูลห้องเรียน", "ดูข้อมูลวันนี้หรือเลือกรายชื่อย้อนหลังของห้องที่คุณดูแล", [
          button("สรุปวันนี้", "summary"),
          button(recordLabels.gate, "records|gate"),
          button(recordLabels.leave, "records|leave"),
          button(recordLabels.late, "records|late"),
          button(recordLabels.absent, "records|absent"),
        ], "brand", "teacher"),
        leaveBubble("จัดการคำขอ", "ตรวจคำขอลาและขอมาสาย หรือยื่นคำขอแทนนักเรียนในห้องที่คุณดูแล", [
          button("คำขอรอตรวจ", "pending"),
          submitForStudent,
        ], "brand", "teacher-requests"),
        leaveBubble("เครื่องมือของครู", "บันทึกเช็กชื่อประจำห้อง ดูตารางสอนและบัญชีที่เชื่อมไว้", [
          button("บันทึกเช็กชื่อ", "roll"),
          button("ตารางสอน", "timetable"),
          button("LINE ของฉัน", "profile"),
        ], "brand", "teacher"),
      ],
    },
  };
}

function submissionHelp() {
  return leaveCard("ยื่นขอมาสายแทนนักเรียน", `พิมพ์ในแชตนี้ โดยใช้รหัสนักเรียนและวันที่ ค.ศ.\nขอมาสายแทน <รหัสนักเรียน> <YYYY-MM-DD> <HH:mm> <เหตุผล>\n\nตัวอย่าง\nขอมาสายแทน 002 ${bangkokToday()} 09:30 รถรับส่งล่าช้า`, [submitForStudent, menuButton], "brand", "teacher");
}

const requestDetails = {
  id: true, studentId: true, termId: true, kind: true, reason: true, startDate: true, endDate: true, expectedArrivalTime: true,
  classroom: { select: { code: true } },
  student: { select: { firstName: true, lastName: true } },
} as const;

function formatRequest(request: {
  reason: string; startDate: Date; endDate: Date; expectedArrivalTime: string | null;
  classroom: { code: string }; student: { firstName: string; lastName: string };
}): string {
  const start = dateLabel.format(request.startDate);
  const date = request.startDate.getTime() === request.endDate.getTime() ? start : `${start} ถึง ${dateLabel.format(request.endDate)}`;
  return [
    `${request.student.firstName} ${request.student.lastName} · ห้อง ${request.classroom.code}`,
    date,
    request.expectedArrivalTime && `คาดว่าจะถึง ${request.expectedArrivalTime} น.`,
    `เหตุผลที่แจ้ง ${request.reason}`,
  ].filter(Boolean).join("\n");
}

async function pendingCards(staffId: string, after?: string): Promise<LineFlexMessage> {
  const requests = await prisma.leaveRequest.findMany({
    where: { ...teacherScope(staffId), status: "PENDING", ...(after ? { id: { gt: after } } : {}) },
    orderBy: { id: "asc" },
    select: requestDetails,
    take: PAGE_SIZE + 1,
  });
  const visible = requests.slice(0, PAGE_SIZE);
  if (!visible.length) {
    return leaveCard("คำขอรอตรวจ", after ? "ถึงท้ายรายการแล้ว" : "ไม่มีคำขอลาหรือขอมาสายที่รอตรวจในห้องที่คุณดูแล",
      after ? [button("กลับหน้าแรก", "pending"), submitForStudent] : [submitForStudent], "brand", "empty");
  }

  const cards = visible.map((request) => leaveBubble(requestTitle(request.kind), formatRequest(request),
    [button("ตรวจคำขอนี้", `review|${request.id}`)], "brand", "pending"));
  const actions: CardAction[] = requests.length > PAGE_SIZE ? [button("รายการถัดไป", `pending|${visible[visible.length - 1].id}`)] : [];
  if (after) actions.push(button("กลับหน้าแรก", "pending"));
  cards.push(leaveBubble("คำขอรอตรวจ", "รายการของห้องที่คุณเป็นครูที่ปรึกษา", [...actions, submitForStudent]));
  return { type: "flex", altText: "คำขอลาและขอมาสายที่รอตรวจ", contents: { type: "carousel", contents: cards } };
}

async function todayCards(staffId: string, page: number): Promise<LineFlexMessage> {
  const date = bangkokToday();
  const label = dateLabel.format(new Date(`${date}T00:00:00Z`));
  const rooms = await getDailyRollCallOverview(date, staffId) ?? [];
  const start = page * PAGE_SIZE;
  const visible = rooms.slice(start, start + PAGE_SIZE);
  if (!visible.length) {
    return leaveCard("สรุปวันนี้", rooms.length ? "ถึงท้ายรายการแล้ว" : "ยังไม่มีห้องที่ปรึกษาในภาคเรียนปัจจุบัน",
      page > 0 ? [button("กลับหน้าแรก", "summary"), menuButton] : [menuButton], "brand", "empty");
  }

  const cards = visible.map((room) => leaveBubble(`ห้อง ${room.classroomCode}`, [
    label,
    `นักเรียนทั้งหมด ${room.total} คน`,
    `มาตรงเวลา ${room.present} · มาสาย ${room.late} · ขาดเรียน ${room.absent}`,
    `ลาป่วย ${room.sickLeave} · ลากิจ ${room.personalLeave}`,
    `ยังไม่เช็ก ${room.unchecked} คน`,
  ].join("\n"), [], "brand", "date"));
  const actions = start + PAGE_SIZE < rooms.length ? [button("ห้องถัดไป", `summary|${page + 1}`)] : [];
  if (page > 0) actions.push(button("กลับหน้าแรก", "summary"));
  cards.push(leaveBubble("สรุปวันนี้", `ห้องที่ปรึกษา ${rooms.length} ห้อง`, [...actions, menuButton]));
  return { type: "flex", altText: "สรุปเช็กชื่อวันนี้ของห้องที่ปรึกษา", contents: { type: "carousel", contents: cards } };
}

async function attendanceRecords(staffId: string, kind: RecordKind, date: string, page: number): Promise<LineFlexMessage> {
  const day = new Date(`${date}T00:00:00Z`);
  const title = recordLabels[kind];
  const scope = teacherScope(staffId);
  const pagination = { orderBy: { id: "asc" as const }, skip: page * PAGE_SIZE, take: PAGE_SIZE + 1 };

  let cards;
  if (kind === "gate") {
    const roster = await getSchoolEntryRoster(date, "", staffId);
    cards = (roster?.students ?? []).slice(pagination.skip, pagination.skip + pagination.take).map((student) => leaveBubble(
      student.name,
      [`ห้อง ${student.classroomCode}`, `เวลาเข้า ${student.checkInAt ? `${student.checkInAt} น.` : "ยังไม่มีบันทึก"}`,
        `เวลาออก ${student.checkOutAt ? `${student.checkOutAt} น.` : "ยังไม่มีบันทึก"}`].join("\n"),
      [], "brand", "date",
    ));
  } else if (kind === "absent") {
    const rows = await prisma.dailyAttendance.findMany({
      where: { ...scope, date: day, status: "ABSENT" },
      ...pagination,
      select: { classroom: { select: { code: true } }, student: { select: { firstName: true, lastName: true } } },
    });
    cards = rows.map(({ student, classroom }) => leaveBubble("บันทึกขาดเรียน", `${student.firstName} ${student.lastName} · ห้อง ${classroom.code}`, [], "danger", "date"));
  } else {
    const rows = await prisma.leaveRequest.findMany({
      where: { ...scope, kind: { in: kind === "late" ? ["LATE"] : ["SICK", "PERSONAL"] }, startDate: { lte: day }, endDate: { gte: day } },
      ...pagination,
      select: { ...requestDetails, status: true },
    });
    cards = rows.map((row) => leaveBubble(requestTitle(row.kind),
      `${formatRequest(row)}\nสถานะ: ${{ PENDING: "รอพิจารณา", APPROVED: "อนุมัติแล้ว", REJECTED: "ไม่อนุมัติ" }[row.status]}`,
      row.status === "PENDING" ? [button("ตรวจคำขอนี้", `review|${row.id}`)] : [], "brand", "date"));
  }
  const actions: CardAction[] = [];
  if (page > 0) actions.push(button("หน้าก่อนหน้า", `records|${kind}|${date}|${page - 1}`));
  if (cards.length > PAGE_SIZE) actions.push(button("หน้าถัดไป", `records|${kind}|${date}|${page + 1}`));
  actions.push({ type: "datetimepicker", label: "เลือกวันที่", data: `teacher|records-date|${kind}`, mode: "date", initial: date }, menuButton);
  const label = dateLabel.format(day);
  if (!cards.length) return leaveCard(title, `${label}\nไม่มีรายการในห้องที่คุณดูแลสำหรับหน้านี้`, actions, "brand", "empty");
  const intro = leaveBubble(title, kind === "absent" ? `${label}\nเฉพาะนักเรียนที่มีบันทึกสถานะขาดเรียน` : label, actions, "brand", "date");
  return { type: "flex", altText: `${title} · ${label}`, contents: { type: "carousel", contents: [intro, ...cards.slice(0, PAGE_SIZE)] } };
}

async function linkedTeacher(lineUserId: string) {
  const teachers = await prisma.user.findMany({
    where: { role: "TEACHER", isActive: true, isDeleted: false, staff: { is: { lineUserId, isDeleted: false } } },
    select: { id: true, role: true, staffId: true },
    take: 2,
  });
  const teacher = teachers.length === 1 ? teachers[0] : null;
  return teacher?.staffId ? { ...teacher, staffId: teacher.staffId } : null;
}

function linkRequired() {
  return leaveCard("เมนูครู", "กรุณาผูกบัญชี LINE กับบัญชีครู 1 บัญชี หรือติดต่อผู้ดูแลระบบ", [], "brand", "empty");
}

export function isTeacherLineMessage(text: string): boolean {
  const value = text.trim();
  return value === "เมนูครู" || /^ขอมาสายแทน(?:\s|$)/u.test(value);
}

export async function handleTeacherLineMessage(lineUserId: string, text: string, replyToken: string, messageId: string): Promise<boolean> {
  if (!isTeacherLineMessage(text)) return false;
  const teacher = await linkedTeacher(lineUserId);
  if (!teacher) return replyLineMessage(replyToken, linkRequired());
  const value = text.trim();
  if (value === "เมนูครู") return replyLineMessage(replyToken, recordsMenu());
  if (value === "ขอมาสายแทน") return replyTeacherLateChoices(teacher, replyToken, ["late-list"]);
  const input = /^ขอมาสายแทน\s+(\S+)\s+(\S+)\s+(\S+)\s+([\s\S]+)$/u.exec(value);
  if (!input) return replyLineMessage(replyToken, submissionHelp());
  const [, studentCode, date, time, reason] = input;
  const result = await createTeacherLateRequest({ studentCode, date, time, reason }, teacher, messageId);
  return replyLineMessage(replyToken, leaveCard("ยื่นขอมาสายแทนนักเรียน", result.message,
    [button("คำขอรอตรวจ", "pending"), menuButton], result.ok ? "success" : "danger"));
}

export async function handleTeacherLinePostback(lineUserId: string, data: string, replyToken: string, selectedDate?: string, selectedTime?: string, eventId?: string): Promise<boolean> {
  const [namespace, ...parts] = data.split("|");
  const [action, target, reason, extra, ...rest] = parts;
  if (namespace !== "teacher" || parts.length > 7) return false;
  const reply = (card: LineFlexMessage) => replyLineMessage(replyToken, card);
  const teacher = await linkedTeacher(lineUserId);
  if (!teacher) return reply(linkRequired());
  const { staffId } = teacher;

  if (isTeacherTool(action)) return replyTeacherTools(teacher, replyToken, parts, { date: selectedDate, eventId });
  if (parts.length > 5) return false;
  if (action?.startsWith("late-")) return replyTeacherLateChoices(teacher, replyToken, parts, { date: selectedDate, time: selectedTime, eventId });
  if (rest.length) return false;
  if (action === "menu" && target === undefined) return reply(recordsMenu());
  if (action === "submit-help" && target === undefined) return replyTeacherLateChoices(teacher, replyToken, ["late-list"]);
  if (isRecordKind(target)) {
    if (action === "records-date" && reason === undefined && selectedDate && validReportDate(selectedDate)) {
      return reply(await attendanceRecords(staffId, target, selectedDate, 0));
    }
    const date = reason ?? bangkokToday();
    if (action === "records" && validReportDate(date) && (extra === undefined || /^\d{1,4}$/.test(extra))) {
      return reply(await attendanceRecords(staffId, target, date, Number(extra ?? 0)));
    }
  }
  if (action === "summary" && !reason && !extra && (target === undefined || /^\d{1,4}$/.test(target))) {
    return reply(await todayCards(staffId, Number(target ?? 0)));
  }
  if (action === "pending" && !reason && !extra && (target === undefined || safeId.test(target))) {
    return reply(await pendingCards(staffId, target));
  }

  const note = reason === "details" || reason === "schedule" ? rejectReasons[reason] : null;
  if (!target || !safeId.test(target) || extra !== undefined ||
      !((["review", "choose-approval", "choose-rejection", "approve"].includes(action) && reason === undefined) || (action === "reject" && note))) {
    return reply(leaveCard("เปิดรายการอีกครั้ง", "ปุ่มนี้ใช้งานไม่ได้ กรุณาเปิดรายการล่าสุดจากเมนูครู", [button("คำขอรอตรวจ", "pending")]));
  }

  const request = await prisma.leaveRequest.findFirst({ where: { ...teacherScope(staffId), status: "PENDING", id: target }, select: requestDetails });
  if (!request) {
    return reply(leaveCard("เปิดคำขอไม่ได้", "คำขอนี้ไม่อยู่ในรายการรอตรวจของคุณแล้ว", [button("คำขอรอตรวจ", "pending")], "brand", "empty"));
  }
  if (action === "approve" || action === "reject") {
    const result = await reviewLeaveRequest(request.id, action === "approve" ? "APPROVED" : "REJECTED", note ?? "", {
      id: teacher.id, role: teacher.role, staffId,
    });
    return reply(leaveCard(result.ok ? "บันทึกผลแล้ว" : "บันทึกผลไม่สำเร็จ", result.message,
      [button("ดูคำขอรอตรวจ", "pending")], result.ok ? "success" : "danger", result.ok ? "approved" : "rejected"));
  }

  const scores = await getBehaviorScores(request.termId, [request.studentId]);
  const score = scores.get(request.studentId) ?? behaviorScore();
  const title = requestTitle(request.kind);
  const lowScore = score < BEHAVIOR_REVIEW_THRESHOLD ? ` · ต่ำกว่า ${BEHAVIOR_REVIEW_THRESHOLD}` : "";
  const detail = `${formatRequest(request)}\nคะแนนความประพฤติ ${score} คะแนน${lowScore}`;
  if (action === "review") {
    return reply(leaveCard(title, detail, [
      button("อนุมัติ", `choose-approval|${request.id}`), button("ไม่อนุมัติ", `choose-rejection|${request.id}`), button("กลับรายการ", "pending"),
    ], "brand", "review"));
  }
  if (action === "choose-approval") {
    return reply(leaveCard("ยืนยันการอนุมัติ", `${title}\n${detail}`, [
      button("ยืนยันอนุมัติ", `approve|${request.id}`), button("ย้อนกลับ", `review|${request.id}`),
    ], "brand", "review"));
  }
  return reply(leaveCard(`ไม่อนุมัติ${title}`, `${detail}\n\nเลือกเหตุผล ระบบจะบันทึกผลและแจ้งเหตุผลนี้ให้ผู้ปกครอง`, [
    button("ข้อมูลในคำขอไม่ครบ", `reject|${request.id}|details`),
    button("วันหรือเวลาไม่ตรงกัน", `reject|${request.id}|schedule`),
    button("ย้อนกลับ", `review|${request.id}`),
  ], "danger", "review"));
}
