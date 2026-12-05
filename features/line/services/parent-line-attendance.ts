import "server-only";

import { bangkokToday, validReportDate } from "@/features/leave/daily-report";
import { leaveBubble, leaveCard } from "@/features/leave/leave-card";
import type { CardAction } from "@/features/line/flex-types";
import { replyLineMessage } from "@/lib/line";
import prisma from "@/lib/prisma";
import { formatBangkokTime, formatThaiDate } from "@/utils/thai-date";

const PREFIX = "parent-attendance";
const PAGE_SIZE = 5;
const title = "เวลาเข้า–ออกโรงเรียน";
const studentDetails = { id: true, firstName: true, lastName: true, studentCode: true } as const;
type Child = { id: string; firstName: string; lastName: string };

function linkedStudentScope(lineUserId: string) {
  return {
    isDeleted: false,
    OR: [
      { guardians: { some: { lineUserId, isDeleted: false } } },
      { lineAccounts: { some: { lineUserId } } },
    ],
  };
}

function action(label: string, data: string): CardAction {
  return { type: "postback", label, data: `${PREFIX}|${data}` };
}

export function isParentAttendanceMessage(text: string): boolean {
  return ["ดูเวลาเข้าออก", "ดูเวลาเข้า–ออก", "ดูเวลาเข้า–ออกวันนี้"].includes(text.trim());
}

async function replyTimes(lineUserId: string, replyToken: string, student: Child, date: string, today: string) {
  const day = new Date(`${date}T00:00:00Z`);
  const entry = await prisma.schoolEntry.findFirst({
    where: { studentId: student.id, date: day, isDeleted: false, student: linkedStudentScope(lineUserId) },
    select: { checkInAt: true, checkOutAt: true },
  });
  const time = (value: Date | null | undefined) => value ? `${formatBangkokTime(value)} น.` : "ยังไม่มีบันทึก";
  const details = [`${student.firstName} ${student.lastName}`, formatThaiDate(day),
    `เวลาเข้า ${time(entry?.checkInAt)}`, `เวลาออก ${time(entry?.checkOutAt)}`,
  ].join("\n");
  const actions: CardAction[] = [
    { type: "datetimepicker", label: "เลือกวันย้อนหลัง", data: `${PREFIX}|date|${student.id}`, mode: "date", initial: date, max: today },
  ];
  if (date !== today) actions.push(action("ดูเวลาวันนี้", `today|${student.id}`));
  actions.push(action("เลือกรายชื่อนักเรียน", "list|0"));
  return replyLineMessage(replyToken, leaveCard(title, details, actions, "brand", "date"));
}

export async function showParentAttendance(lineUserId: string, replyToken: string, page?: number): Promise<boolean> {
  const current = page ?? 0;
  const students = await prisma.student.findMany({
    where: linkedStudentScope(lineUserId),
    select: studentDetails,
    orderBy: { studentCode: "asc" },
    skip: current * PAGE_SIZE,
    take: PAGE_SIZE + 1,
  });
  if (page === undefined && students.length === 1) {
    const today = bangkokToday();
    return replyTimes(lineUserId, replyToken, students[0], today, today);
  }
  const navigation: CardAction[] = [];
  if (current > 0) navigation.push(action("หน้าก่อนหน้า", `list|${current - 1}`));
  if (students.length > PAGE_SIZE) navigation.push(action("หน้าถัดไป", `list|${current + 1}`));
  if (!students.length) {
    const message = current > 0 ? "ไม่มีรายชื่อในหน้านี้" : "LINE นี้ยังไม่ได้ผูกกับนักเรียน กรุณาขอรหัสเชื่อมบัญชีจากโรงเรียน";
    return replyLineMessage(replyToken, leaveCard(title, message, navigation, "brand", "empty"));
  }
  const cards = students.slice(0, PAGE_SIZE).map((student) => leaveBubble(
    `${student.firstName} ${student.lastName}`, `รหัสนักเรียน ${student.studentCode}`,
    [action("ดูเวลาวันนี้", `today|${student.id}`)], "brand", "student",
  ));
  if (navigation.length) cards.push(leaveBubble("เลือกนักเรียน", `หน้าที่ ${current + 1}`, navigation, "brand", "student"));
  return replyLineMessage(replyToken, { type: "flex", altText: "เลือกนักเรียนเพื่อดูเวลาเข้า–ออกโรงเรียน", contents: { type: "carousel", contents: cards } });
}

export async function handleParentAttendancePostback(lineUserId: string, data: string, selectedDate: string | undefined, replyToken: string): Promise<boolean> {
  const [prefix, step, target, ...rest] = data.split("|");
  if (prefix !== PREFIX || rest.length) return false;
  if (step === "start" && target === undefined) return showParentAttendance(lineUserId, replyToken);
  if (step === "list" && /^\d{1,3}$/.test(target ?? "")) return showParentAttendance(lineUserId, replyToken, Number(target));
  if ((step !== "today" && step !== "date") || !/^[a-zA-Z0-9_-]{1,100}$/.test(target ?? "")) return false;

  const today = bangkokToday();
  const date = step === "today" ? today : selectedDate;
  if (!date || !validReportDate(date) || date > today) {
    return replyLineMessage(replyToken, leaveCard(title, "กรุณาเลือกวันนี้หรือวันที่ผ่านมา", [action("ดูเวลาวันนี้", `today|${target}`)]));
  }

  const student = await prisma.student.findFirst({
    where: { id: target, ...linkedStudentScope(lineUserId) },
    select: studentDetails,
  });
  if (!student) {
    return replyLineMessage(replyToken, leaveCard(title, "ไม่พบสิทธิ์ดูข้อมูลนักเรียนคนนี้ กรุณาเลือกจากรายชื่อที่ผูกกับ LINE นี้",
      [action("เลือกรายชื่อนักเรียน", "list|0")], "brand", "empty"));
  }
  return replyTimes(lineUserId, replyToken, student, date, today);
}
