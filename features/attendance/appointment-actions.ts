"use server";

import { revalidatePath } from "next/cache";
import { requireRoles } from "@/lib/dal";
import { runAction } from "@/lib/action-error";
import prisma from "@/lib/prisma";
import { STAFF_ROLES } from "@/features/auth/roles";
import { bangkokToday, validReportDate } from "@/features/leave/daily-report";
import type { ActionResult } from "@/types/form";
import { saveStudentAppointment } from "./services/student-appointments";
import { schoolHolidayDates } from "./services/school-holidays";

export async function createStudentAppointmentAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const user = await requireRoles(STAFF_ROLES);
  return runAction(async () => {
    const result = await saveStudentAppointment({
      date: form.get("date"), title: form.get("title"),
      startTime: form.get("startTime"), endTime: form.get("endTime"),
      students: form.getAll("studentId"),
    }, user);
    if (result.ok) revalidatePath("/dashboard/attendance");
    return result;
  });
}

export async function setSchoolHolidayAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const user = await requireRoles(["ADMIN"]);
  const date = form.get("date");
  const command = form.get("command");
  if (typeof date !== "string" || !validReportDate(date) || (command !== "add" && command !== "remove")) {
    return { ok: false, message: "กรุณาตรวจวันที่ก่อนบันทึก" };
  }
  return runAction(async () => {
    const result = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('behavior-absence-setting', 0))`;
      const dates = await schoolHolidayDates(tx);
      const next = command === "add" ? [...new Set([...dates, date])].sort() : dates.filter((day) => day !== date);
      if (next.length > 120) return { ok: false, message: "กำหนดวันหยุดได้สูงสุด 120 วัน กรุณานำวันที่เก่าออกก่อน" };
      if (next.length === dates.length) return { ok: true, message: "วันที่เลือกอยู่ในสถานะนี้แล้ว" };
      await tx.behaviorAbsenceRule.upsert({
        where: { id: 1 },
        create: { id: 1, excludedDates: next, effectiveFrom: new Date(`${bangkokToday()}T00:00:00Z`) },
        update: { excludedDates: next },
      });
      await tx.auditLog.create({ data: { actorId: user.id, action: "attendance.school-holiday." + command, targetType: "settings", detail: date } });
      return { ok: true, message: command === "add" ? "กำหนดวันหยุดแล้ว" : "นำวันที่เลือกออกจากวันหยุดแล้ว" };
    });
    if (result.ok) {
      revalidatePath("/dashboard/attendance");
      revalidatePath("/dashboard/behavior");
    }
    return result;
  });
}
