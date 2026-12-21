import "server-only";

import PDFDocument from "pdfkit";
import path from "node:path";
import type { StudentAttendanceExportRow } from "@/features/attendance/services/school-entry-student-export";

const WIDTH = 841.89;
const HEIGHT = 595.28;
const MARGIN = 28;
const CONTENT = WIDTH - MARGIN * 2;
const NAVY = "#123e68";
const TEXT = "#24384c";
const MUTED = "#62788e";
const GRID = "#dbe5ef";
const REGULAR = path.join(process.cwd(), "public/fonts/prompt/Prompt-Regular.ttf");
const BOLD = path.join(process.cwd(), "public/fonts/prompt/Prompt-Bold.ttf");

const number = (value: number) => value.toLocaleString("th-TH");
const thaiDate = (iso: string) => new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00.000Z`));

export async function createSchoolEntryStudentExportPdf(input: {
  rows: StudentAttendanceExportRow[];
  from: string;
  to: string;
  classroomLabel: string;
  generatedAt: Date;
}): Promise<Uint8Array> {
  const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 0, autoFirstPage: false, bufferPages: true, compress: true,
    info: { Title: "รายงานรายละเอียดการเข้า–ออกโรงเรียนรายบุคคล", Author: "Chumkosoft School" } });
  doc.registerFont("Prompt", REGULAR);
  doc.registerFont("PromptBold", BOLD);
  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const complete = new Promise<Uint8Array>((resolve, reject) => { doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject); });
  const write = (text: string, x: number, y: number, width: number, options: { size?: number; bold?: boolean; color?: string; align?: PDFKit.Mixins.TextOptions["align"] } = {}) => {
    doc.font(options.bold ? "PromptBold" : "Prompt").fontSize(options.size ?? 8).fillColor(options.color ?? TEXT).text(text, x, y, { width, align: options.align ?? "left" });
  };
  const headers = ["ห้องเรียน", "รหัสนักเรียน", "ชื่อ–นามสกุล", "สแกนเข้า\n(ครั้ง)", "สแกนออก\n(ครั้ง)", "ไม่สแกน\nเลย", "ขาด\n(วัน)", "ลาป่วย\n(วัน)", "ลากิจ\n(วัน)", "มาสายจาก\nเช็กชื่อ (วัน)", "สแกนสาย\n(ครั้ง)"];
  const widths = [66, 72, 171, 55, 55, 55, 48, 52, 48, 78, CONTENT - 700];
  const generatedAt = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" }).format(input.generatedAt);
  let y = 0;
  const addPage = (continued = false) => {
    doc.addPage({ size: "A4", layout: "landscape", margin: 0 });
    doc.rect(0, 0, WIDTH, 6).fill("#1684d4");
    write("CHUMKOSOFT SCHOOL", MARGIN, 20, 220, { size: 8, bold: true, color: "#1684d4" });
    write(`รายงานรายละเอียดการเข้า–ออกโรงเรียนรายบุคคล${continued ? " (ต่อ)" : ""}`, MARGIN, 39, CONTENT, { size: 16, bold: true, color: NAVY });
    write(`${thaiDate(input.from)} – ${thaiDate(input.to)}  ·  ${input.classroomLabel}`, MARGIN, 65, CONTENT, { size: 9, bold: true });
    write(`จัดทำ ${generatedAt} น.  ·  รวม ${number(input.rows.length)} รายการ`, MARGIN, 82, CONTENT, { size: 8, color: MUTED });
    y = 105;
    let x = MARGIN;
    headers.forEach((header, index) => {
      doc.rect(x, y, widths[index], 34).fillAndStroke("#eaf3fb", "#b7c8d8");
      write(header, x + 4, y + 5, widths[index] - 8, { size: 7.2, bold: true, color: NAVY, align: index < 3 ? "left" : "center" });
      x += widths[index];
    });
    y += 34;
  };
  addPage();
  if (!input.rows.length) {
    doc.rect(MARGIN, y, CONTENT, 40).fillAndStroke("#ffffff", GRID);
    write("ไม่มีข้อมูลนักเรียนในห้องและช่วงวันที่เลือก", MARGIN + 8, y + 12, CONTENT - 16, { size: 9, color: MUTED });
  } else {
    input.rows.forEach((row, index) => {
      const values = [row.classroomCode, row.studentCode, row.studentName, number(row.checkIns), number(row.checkOuts), row.neverScanned ? "ใช่" : "ไม่ใช่", number(row.absences), number(row.sickLeaves), number(row.personalLeaves), number(row.rollCallLates), number(row.scanLates)];
      const height = Math.max(25, doc.font("Prompt").fontSize(7.5).heightOfString(row.studentName, { width: widths[2] - 8 }) + 10);
      if (y + height > HEIGHT - 34) addPage(true);
      let x = MARGIN;
      values.forEach((value, cellIndex) => {
        doc.rect(x, y, widths[cellIndex], height).fillAndStroke(index % 2 ? "#f8fbfe" : "#ffffff", GRID);
        write(value, x + 4, y + 6, widths[cellIndex] - 8, { size: 7.5, align: cellIndex < 3 ? "left" : "center" });
        x += widths[cellIndex];
      });
      y += height;
    });
  }
  const pages = doc.bufferedPageRange();
  for (let page = pages.start; page < pages.start + pages.count; page += 1) {
    doc.switchToPage(page);
    doc.font("Prompt").fontSize(7).fillColor(MUTED).text("CHUMKOSOFT SCHOOL", MARGIN, HEIGHT - 22, { width: 200, lineBreak: false });
    doc.text(`หน้า ${page + 1}/${pages.count}`, WIDTH - MARGIN - 70, HEIGHT - 22, { width: 70, align: "right", lineBreak: false });
  }
  doc.end();
  return complete;
}
