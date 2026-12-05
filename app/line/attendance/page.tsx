import type { Metadata } from "next";
import { connection } from "next/server";
import { LineAttendance } from "@/features/line/components/line-attendance";
import { getAttendanceLiffConfig } from "@/features/line/services/attendance-liff-config";

export const metadata: Metadata = { title: "เช็กชื่อประจำห้อง · Chumkosoft", robots: { index: false, follow: false } };

export default async function LineAttendancePage() {
  await connection();
  const config = getAttendanceLiffConfig();
  return <LineAttendance liffId={config?.liffId} />;
}
