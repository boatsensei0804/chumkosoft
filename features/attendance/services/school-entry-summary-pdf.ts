import "server-only";
import PDFDocument from "pdfkit";
import path from "node:path";
import type { SchoolEntryGroupBy, SchoolEntrySummaryResult } from "@/features/attendance/services/school-entry-summary";

const REGULAR = path.join(process.cwd(), "public/fonts/prompt/Prompt-Regular.ttf");
const BOLD = path.join(process.cwd(), "public/fonts/prompt/Prompt-Bold.ttf");
const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 40;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const NAVY = "#123e68";
const BLUE = "#1684d4";
const GREEN = "#15966b";
const AMBER = "#c57812";
const TEXT = "#24384c";
const MUTED = "#62788e";
const GRID = "#dbe5ef";
const GROUP_LABEL: Record<SchoolEntryGroupBy, string> = { day: "รายวัน", week: "รายสัปดาห์", month: "รายเดือน", term: "รายเทอม", year: "รายปีการศึกษา" };
const WEEKDAY_LABEL = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];

const number = (value: number) => value.toLocaleString("th-TH");

function thaiDate(iso: string, style: "medium" | "long" = "medium"): string {
  return new Intl.DateTimeFormat("th-TH", { dateStyle: style, timeZone: "UTC" }).format(new Date(`${iso}T00:00:00.000Z`));
}

function drawTable(doc: PDFKit.PDFDocument, input: {
  title: string;
  headers: string[];
  widths: number[];
  rows: string[][];
  addContinuationPage: () => void;
  getY: () => number;
  setY: (value: number) => void;
}): void {
  const { title, headers, widths, rows, addContinuationPage, getY, setY } = input;
  const drawHeader = () => {
    const height = Math.max(30, ...headers.map((text, index) => doc.font(BOLD).fontSize(8.5).heightOfString(text, { width: widths[index] - 12 }) + 12));
    let x = MARGIN;
    headers.forEach((text, index) => {
      doc.rect(x, getY(), widths[index], height).fillAndStroke("#eaf3fb", "#b7c8d8");
      doc.font(BOLD).fontSize(8.5).fillColor(NAVY).text(text, x + 6, getY() + 6, { width: widths[index] - 12, align: index ? "center" : "left" });
      x += widths[index];
    });
    setY(getY() + height);
  };
  const drawTitle = (continued = false) => {
    doc.font(BOLD).fontSize(11).fillColor(NAVY).text(`${title}${continued ? " (ต่อ)" : ""}`, MARGIN, getY(), { width: CONTENT_WIDTH });
    setY(getY() + 22);
    drawHeader();
  };

  drawTitle();
  if (!rows.length) {
    doc.rect(MARGIN, getY(), CONTENT_WIDTH, 34).fillAndStroke("#ffffff", GRID);
    doc.font("Prompt").fontSize(9).fillColor(MUTED).text("ไม่มีข้อมูลในช่วงเวลาที่เลือก", MARGIN + 8, getY() + 9, { width: CONTENT_WIDTH - 16 });
    setY(getY() + 44);
    return;
  }
  rows.forEach((row, rowIndex) => {
    const height = Math.max(29, ...row.map((text, index) => doc.font("Prompt").fontSize(8.7).heightOfString(text, { width: widths[index] - 12 }) + 12));
    if (getY() + height > PAGE_HEIGHT - 64) {
      addContinuationPage();
      drawTitle(true);
    }
    let x = MARGIN;
    row.forEach((text, index) => {
      doc.rect(x, getY(), widths[index], height).fillAndStroke(rowIndex % 2 ? "#f8fbfe" : "#ffffff", GRID);
      doc.font("Prompt").fontSize(8.7).fillColor(TEXT).text(text, x + 6, getY() + 6, { width: widths[index] - 12, align: index ? "center" : "left" });
      x += widths[index];
    });
    setY(getY() + height);
  });
  setY(getY() + 20);
}

export async function createSchoolEntrySummaryPdf(input: {
  report: SchoolEntrySummaryResult;
  from: string;
  to: string;
  groupBy: SchoolEntryGroupBy;
  generatedAt: Date;
  scope: "ทั้งโรงเรียน" | "ห้องที่ครูดูแล";
  weekdays?: number[];
}): Promise<Uint8Array> {
  const doc = new PDFDocument({ size: "A4", margin: 0, autoFirstPage: false, bufferPages: true, compress: true,
    info: { Title: "รายงานสรุปการเข้า–ออกโรงเรียน", Author: "Chumkosoft School" } });
  doc.registerFont("Prompt", REGULAR);
  doc.registerFont("PromptBold", BOLD);
  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const complete = new Promise<Uint8Array>((resolve, reject) => { doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject); });

  let y = 0;
  const setY = (value: number) => { y = value; };
  const getY = () => y;
  const write = (value: string, x: number, top: number, width: number, size = 10, bold = false, color = TEXT, align: PDFKit.Mixins.TextOptions["align"] = "left", lineBreak = true) => {
    doc.font(bold ? "PromptBold" : "Prompt").fontSize(size).fillColor(color).text(value, x, top, { width, align, lineBreak });
  };
  const addPage = (section?: string) => {
    doc.addPage({ size: "A4", margin: 0 });
    doc.rect(0, 0, PAGE_WIDTH, 7).fill(BLUE);
    y = 36;
    write("CHUMKOSOFT SCHOOL", MARGIN, y, 240, 9, true, BLUE);
    if (section) write(section, MARGIN, y + 22, CONTENT_WIDTH, 17, true, NAVY);
    y += section ? 52 : 20;
  };
  const addContinuationPage = () => addPage("รายละเอียดรายงาน (ต่อ)");
  const sectionTitle = (title: string, top = y) => {
    write(title, MARGIN, top, CONTENT_WIDTH, 11, true, NAVY);
    doc.moveTo(MARGIN, top + 19).lineTo(PAGE_WIDTH - MARGIN, top + 19).lineWidth(0.7).strokeColor(GRID).stroke();
    return top + 27;
  };
  const rangeText = input.from === input.to ? thaiDate(input.from, "long") : `${thaiDate(input.from)} – ${thaiDate(input.to)}`;
  const generated = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" }).format(input.generatedAt);

  addPage();
  write("รายงานสรุปการเข้า–ออกโรงเรียน", MARGIN, 48, CONTENT_WIDTH, 20, true, NAVY);
  write(rangeText, MARGIN, 78, CONTENT_WIDTH, 11, true, TEXT);
  const dayNote = input.groupBy === "week" ? ` · นับ ${[...(input.weekdays ?? [1, 2, 3, 4, 5])].sort((a, b) => a - b).map((day) => WEEKDAY_LABEL[day]).join(", ")}` : "";
  write(`${input.scope}  ·  ${GROUP_LABEL[input.groupBy]}${dayNote}  ·  จัดทำ ${generated} น.`, MARGIN, 99, CONTENT_WIDTH, 8.5, false, MUTED);

  const metrics = [
    { label: "นักเรียนในทะเบียน", value: input.report.enrolledStudents, unit: "คน", color: NAVY },
    { label: "มาไม่ซ้ำ", value: input.report.totals.students, unit: "คน", color: BLUE },
    { label: "บันทึกเข้า", value: input.report.totals.checkIns, unit: "ครั้ง", color: GREEN },
    { label: "บันทึกออก", value: input.report.totals.checkOuts, unit: "ครั้ง", color: BLUE },
    { label: "มาสาย", value: input.report.totals.late, unit: "ครั้ง", color: AMBER },
  ];
  const cardY = 122;
  const cardGap = 7;
  const cardWidth = (CONTENT_WIDTH - cardGap * (metrics.length - 1)) / metrics.length;
  metrics.forEach((metric, index) => {
    const x = MARGIN + index * (cardWidth + cardGap);
    doc.roundedRect(x, cardY, cardWidth, 72, 8).fillAndStroke("#f5f9fd", "#dbe6f0");
    doc.roundedRect(x, cardY, 4, 72, 2).fill(metric.color);
    write(metric.label, x + 10, cardY + 10, cardWidth - 17, 7.6, true, MUTED);
    write(number(metric.value), x + 10, cardY + 29, cardWidth - 18, 18, true, metric.color);
    write(metric.unit, x + 10, cardY + 53, cardWidth - 17, 8, false, TEXT);
  });

  const ratio = input.report.enrolledStudents > 0 ? Math.min(1, input.report.totals.students / input.report.enrolledStudents) : 0;
  write("สัดส่วนนักเรียนที่มีบันทึก", MARGIN, 207, 210, 9, true, TEXT);
  write(`${Math.round(ratio * 100)}%  (${number(input.report.totals.students)} จาก ${number(input.report.enrolledStudents)} คน)`, PAGE_WIDTH - MARGIN - 210, 207, 210, 9, true, NAVY, "right");
  doc.roundedRect(MARGIN, 224, CONTENT_WIDTH, 8, 4).fill("#e5edf5");
  if (ratio > 0) doc.roundedRect(MARGIN, 224, CONTENT_WIDTH * ratio, 8, 4).fill(BLUE);

  y = sectionTitle(`แนวโน้มการเข้า–ออก ${GROUP_LABEL[input.groupBy]}`, 251);
  const legendY = y + 2;
  doc.circle(MARGIN + 5, legendY + 6, 4).fill(GREEN);
  write("เข้าโรงเรียน", MARGIN + 14, legendY, 78, 8, false, MUTED);
  doc.circle(MARGIN + 105, legendY + 6, 4).fill(BLUE);
  write("ออกจากโรงเรียน", MARGIN + 114, legendY, 100, 8, false, MUTED);
  const plotX = MARGIN + 43;
  const plotY = legendY + 22;
  const plotWidth = CONTENT_WIDTH - 49;
  const plotHeight = 113;
  const periods = input.report.periods;
  const maxValue = Math.max(1, ...periods.flatMap((period) => [period.checkIns, period.checkOuts]));
  for (let line = 0; line <= 3; line += 1) {
    const value = Math.ceil(maxValue * (3 - line) / 3);
    const gridY = plotY + plotHeight * line / 3;
    doc.moveTo(plotX, gridY).lineTo(plotX + plotWidth, gridY).lineWidth(line === 3 ? 0.8 : 0.4).strokeColor(line === 3 ? "#9baec0" : GRID).stroke();
    write(number(value), MARGIN, gridY - 5, 34, 7, false, MUTED, "right", false);
  }
  if (periods.length) {
    const bucketWidth = plotWidth / periods.length;
    const barWidth = Math.max(0.7, Math.min(8, bucketWidth * 0.28));
    periods.forEach((period, index) => {
      const center = plotX + bucketWidth * (index + 0.5);
      const inHeight = period.checkIns / maxValue * plotHeight;
      const outHeight = period.checkOuts / maxValue * plotHeight;
      doc.rect(center - barWidth - 0.7, plotY + plotHeight - inHeight, barWidth, inHeight).fill(GREEN);
      doc.rect(center + 0.7, plotY + plotHeight - outHeight, barWidth, outHeight).fill(BLUE);
      const labelEvery = Math.max(1, Math.ceil(periods.length / 8));
      if (index % labelEvery === 0 || index === periods.length - 1) {
        const label = period.label.length > 13 ? period.label.slice(0, 12) : period.label;
        write(label, center - 29, plotY + plotHeight + 5, 58, 6.5, false, MUTED, "center", false);
      }
    });
  } else {
    write("ไม่มีรายการเข้า–ออกในช่วงวันที่เลือก", plotX, plotY + 45, plotWidth, 9, false, MUTED, "center");
  }

  const rankedRooms = [...input.report.classrooms].sort((a, b) => b.checkIns - a.checkIns || a.classroomCode.localeCompare(b.classroomCode, "th")).slice(0, 8);
  const roomChartTop = 438;
  y = sectionTitle("ห้องเรียนที่มีรายการเข้า–ออก", roomChartTop);
  write("แสดง 8 ห้องที่มีบันทึกเข้ามากที่สุด · เปรียบเทียบจำนวนครั้งเข้าและออก", MARGIN, y, CONTENT_WIDTH, 8, false, MUTED);
  const roomLegendY = y + 17;
  doc.circle(MARGIN + 5, roomLegendY + 5, 3.5).fill(GREEN);
  write("เข้า", MARGIN + 13, roomLegendY, 35, 7.5, false, MUTED);
  doc.circle(MARGIN + 52, roomLegendY + 5, 3.5).fill(BLUE);
  write("ออก", MARGIN + 60, roomLegendY, 35, 7.5, false, MUTED);
  const rowTop = roomLegendY + 15;
  const roomBarX = MARGIN + 90;
  const roomBarWidth = 250;
  const roomValueX = roomBarX + roomBarWidth + 8;
  const maxRoomValue = Math.max(1, ...rankedRooms.flatMap((room) => [room.checkIns, room.checkOuts]));
  rankedRooms.forEach((room, index) => {
    const top = rowTop + index * 27;
    write(room.classroomCode, MARGIN, top + 2, 82, 8, true, TEXT, "left", false);
    const inWidth = room.checkIns / maxRoomValue * roomBarWidth;
    const outWidth = room.checkOuts / maxRoomValue * roomBarWidth;
    doc.roundedRect(roomBarX, top, Math.max(1, inWidth), 7, 3.5).fill(GREEN);
    doc.roundedRect(roomBarX, top + 10, Math.max(1, outWidth), 7, 3.5).fill(BLUE);
    write(`${number(room.checkIns)} / ${number(room.checkOuts)}`, roomValueX, top + 3, PAGE_WIDTH - MARGIN - roomValueX, 7.5, true, TEXT, "right", false);
  });
  if (!rankedRooms.length) write("ยังไม่มีห้องเรียนที่มีรายการในช่วงวันที่เลือก", MARGIN, rowTop + 3, CONTENT_WIDTH, 8.5, false, MUTED);

  addPage("รายละเอียดตัวเลข");
  const roomWidths = [105, 74, 74, 82, 82, CONTENT_WIDTH - 417];
  drawTable(doc, {
    title: "ผลสรุปรายห้อง", headers: ["ห้องเรียน", "ในทะเบียน\n(คน)", "มาไม่ซ้ำ\n(คน)", "เข้า\n(ครั้ง)", "ออก\n(ครั้ง)", "มาสาย\n(ครั้ง)"], widths: roomWidths,
    rows: [...input.report.classrooms].sort((a, b) => a.classroomCode.localeCompare(b.classroomCode, "th")).map((room) => [
      `ห้อง ${room.classroomCode}`, number(room.enrolledStudents), number(room.students), number(room.checkIns), number(room.checkOuts), number(room.late),
    ]), addContinuationPage, getY, setY,
  });
  const periodWidths = [CONTENT_WIDTH - 300, 75, 75, 75, 75];
  drawTable(doc, {
    title: `สรุปแนวโน้ม${GROUP_LABEL[input.groupBy]}`, headers: ["ช่วงเวลา", "คนไม่ซ้ำ", "เข้า\n(ครั้ง)", "ออก\n(ครั้ง)", "มาสาย\n(ครั้ง)"], widths: periodWidths,
    rows: input.report.periods.map((period) => [period.label, number(period.students), number(period.checkIns), number(period.checkOuts), number(period.late)]),
    addContinuationPage, getY, setY,
  });
  addPage("สรุปแยกห้องเรียนรายวัน");
  const dailyRoomWidths = [115, CONTENT_WIDTH - 115 - 78 - 78 - 78 - 78, 78, 78, 78, 78];
  drawTable(doc, {
    title: `สรุปแต่ละห้องในแต่ละวัน (${number(input.report.dailyClassrooms.length)} รายการห้อง/วัน)`,
    headers: ["วันที่", "ห้องเรียน", "มาไม่ซ้ำ\n(คน)", "เข้า\n(ครั้ง)", "ออก\n(ครั้ง)", "มาสาย\n(ครั้ง)"], widths: dailyRoomWidths,
    rows: input.report.dailyClassrooms.map((row) => [thaiDate(row.date.toISOString().slice(0, 10)), row.classroomCode, number(row.students), number(row.checkIns), number(row.checkOuts), number(row.late)]),
    addContinuationPage: () => addPage("สรุปแยกห้องเรียนรายวัน (ต่อ)"), getY, setY,
  });
  addPage("รายชื่อนักเรียนมาสาย");
  const lateWidths = [105, CONTENT_WIDTH - 105 - 75 - 75, 75, 75];
  drawTable(doc, {
    title: `รายชื่อผู้เรียนที่มาสาย (${number(input.report.lateStudents.length)} รายการ)`,
    headers: ["วันที่", "ชื่อ–นามสกุล", "ห้องเรียน", "เวลาเข้า"], widths: lateWidths,
    rows: input.report.lateStudents.map((student) => [
      thaiDate(student.date.toISOString().slice(0, 10)), student.studentName, student.classroomCode,
      new Intl.DateTimeFormat("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok", hourCycle: "h23" }).format(student.checkInAt),
    ]), addContinuationPage: () => addPage("รายชื่อนักเรียนมาสาย (ต่อ)"), getY, setY,
  });

  const pages = doc.bufferedPageRange();
  for (let page = pages.start; page < pages.start + pages.count; page += 1) {
    doc.switchToPage(page);
    doc.font("Prompt").fontSize(8).fillColor(MUTED).text("CHUMKOSOFT SCHOOL", MARGIN, PAGE_HEIGHT - 27, { width: 200, lineBreak: false });
    doc.text(`หน้า ${page + 1}/${pages.count}`, PAGE_WIDTH - MARGIN - 70, PAGE_HEIGHT - 27, { width: 70, align: "right", lineBreak: false });
  }
  doc.end();
  return complete;
}
