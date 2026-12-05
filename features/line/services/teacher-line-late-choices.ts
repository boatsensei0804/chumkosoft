import "server-only";

import { bangkokToday, validReportDate } from "@/features/leave/daily-report";
import { leaveBubble, leaveCard } from "@/features/leave/leave-card";
import { validArrivalTime } from "@/features/leave/request-kind";
import { createTeacherLateRequest, getTeacherLateForm } from "@/features/leave/services/teacher-late-request";
import type { CardAction } from "@/features/line/flex-types";
import { replyLineMessage } from "@/lib/line";
import { formatThaiDate } from "@/utils/thai-date";

type Teacher = Parameters<typeof getTeacherLateForm>[0];
type PostbackContext = { date?: string; time?: string; eventId?: string };

const pageSize = 5;
const title = "ยื่นขอมาสายแทน";
const reasons = [
  { key: "traffic", label: "เดินทางล่าช้า", text: "การเดินทางล่าช้า" },
  { key: "doctor", label: "พบแพทย์ก่อนมาเรียน", text: "ไปพบแพทย์ก่อนเข้าเรียน" },
  { key: "family", label: "ธุระครอบครัว", text: "มีธุระครอบครัวก่อนเข้าเรียน" },
];

function button(label: string, step: string) {
  return { type: "postback" as const, label, data: `teacher|${step}` };
}

const chooseStudent = button("เลือกรายชื่อนักเรียน", "late-list");
const menu = button("เมนูครู", "menu");

export async function replyTeacherLateChoices(teacher: Teacher, replyToken: string, parts: string[], context: PostbackContext = {}): Promise<boolean> {
  const reply = (heading: string, detail: string, actions: CardAction[], tone: "brand" | "success" | "danger" = "brand") =>
    replyLineMessage(replyToken, leaveCard(heading, detail, actions, tone, "teacher"));
  const [step, target, dateValue, arrivalValue, reasonKey, ...rest] = parts;

  if (step === "late-list" && (target === undefined || /^\d{1,3}$/.test(target)) && parts.length <= 2) {
    const page = Number(target ?? 0);
    const form = await getTeacherLateForm(teacher, { skip: page * pageSize, take: pageSize + 1 });
    const students = form?.students ?? [];
    const navigation: CardAction[] = [];
    if (page > 0) navigation.push(button("หน้าก่อนหน้า", `late-list|${page - 1}`));
    if (students.length > pageSize) navigation.push(button("หน้าถัดไป", `late-list|${page + 1}`));
    if (!students.length) return reply(title, page ? "ไม่มีรายชื่อในหน้านี้" : "ยังไม่มีนักเรียนในห้องที่คุณดูแลในภาคเรียนนี้", [...navigation, menu]);

    const header = leaveBubble("เลือกนักเรียน", `รายชื่อห้องที่คุณดูแล · หน้า ${page + 1}`, [...navigation, menu], "brand", "teacher");
    const cards = students.slice(0, pageSize).map((student) => leaveBubble("เลือกนักเรียนคนนี้", student.label,
      [button("เลือก", `late-student|${student.id}`)], "brand", "student"));
    return replyLineMessage(replyToken, { type: "flex", altText: "เลือกนักเรียนเพื่อยื่นขอมาสายแทน", contents: { type: "carousel", contents: [header, ...cards] } });
  }

  const invalid = () => reply(title, "ข้อมูลไม่ครบหรือไม่ถูกต้อง กรุณาเลือกรายชื่อและเริ่มใหม่", [chooseStudent, menu]);
  if (!target || !/^[a-zA-Z0-9_-]{1,100}$/.test(target) || rest.length) return invalid();

  const form = await getTeacherLateForm(teacher, { studentId: target });
  const student = form?.students[0];
  if (!form || !student) return reply(title, "ไม่พบนักเรียนในห้องที่คุณมีสิทธิ์ดูแล", [chooseStudent, menu]);

  const today = bangkokToday();
  const datePicker: CardAction = {
    type: "datetimepicker", label: "เลือกวันที่", data: `teacher|late-date|${target}`, mode: "date", min: form.start, max: form.end,
    initial: today < form.start ? form.start : today > form.end ? form.end : today,
  };
  if (step === "late-student" && parts.length === 2 && form.start !== form.end) {
    return reply("เลือกวันที่ขอมาสาย", student.label, [datePicker, chooseStudent]);
  }

  const date = step === "late-date" ? context.date : step === "late-student" ? form.start : dateValue;
  if (!date || !validReportDate(date) || date < form.start || date > form.end) return invalid();
  const detail = `${student.label}\nวันที่ ${formatThaiDate(new Date(`${date}T00:00:00Z`))}`;
  const timePicker: CardAction = {
    type: "datetimepicker", label: "เลือกเวลา", data: `teacher|late-time|${target}|${date}`, mode: "time", initial: "09:00",
  };
  if ((step === "late-date" || (step === "late-student" && form.start === form.end)) && parts.length === 2) {
    return reply("เลือกเวลาที่คาดว่าจะถึง", detail, [timePicker, ...(form.start !== form.end ? [datePicker] : []), chooseStudent]);
  }

  const time = step === "late-time" ? context.time : arrivalValue;
  if (!time || !validArrivalTime(time)) return invalid();
  const fullDetail = `${detail}\nคาดว่าจะถึง ${time} น.`;
  if (step === "late-time" && parts.length === 3) {
    return reply("เลือกเหตุผล", fullDetail, [
      ...reasons.map((reason) => button(reason.label, `late-reason|${target}|${date}|${time}|${reason.key}`)),
      timePicker, chooseStudent,
    ]);
  }

  const reason = reasons.find(({ key }) => key === reasonKey);
  if (!reason || parts.length !== 5) return invalid();
  if (step === "late-reason") {
    return reply("ตรวจคำขอก่อนส่ง", `${fullDetail}\nเหตุผล: ${reason.text}`, [
      button("ยืนยันส่งคำขอ", `late-confirm|${target}|${date}|${time}|${reason.key}`), timePicker, chooseStudent,
    ]);
  }
  if (step === "late-confirm" && context.eventId) {
    const result = await createTeacherLateRequest({ studentId: target, date, time, reason: reason.text }, teacher, `postback:${context.eventId}`);
    return reply(title, result.message, [button("คำขอรอตรวจ", "pending"), menu], result.ok ? "success" : "danger");
  }
  return invalid();
}
