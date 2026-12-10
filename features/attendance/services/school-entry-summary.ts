export type SchoolEntryGroupBy = "day" | "week" | "month" | "term" | "year";

export interface SchoolEntrySummaryInput {
  groupBy: SchoolEntryGroupBy;
  weekdays?: number[];
  terms: { id: string; name: string; academicYearId: string; academicYearName: string }[];
  enrollments: { termId: string; studentId: string; studentName?: string; classroomId: string; classroomCode: string; gradeLevel: string }[];
  entries: { termId: string; studentId: string; date: Date; checkInAt: Date | null; checkOutAt: Date | null; isLate: boolean }[];
}

export interface SchoolEntrySummaryCounts {
  students: number;
  checkIns: number;
  checkOuts: number;
  late: number;
}

export interface SchoolEntrySummaryPeriod extends SchoolEntrySummaryCounts {
  key: string;
  label: string;
}

export interface SchoolEntrySummaryResult {
  enrolledStudents: number;
  totals: SchoolEntrySummaryCounts;
  classrooms: (SchoolEntrySummaryCounts & { classroomId: string; classroomCode: string; gradeLevel: string; enrolledStudents: number })[];
  periods: SchoolEntrySummaryPeriod[];
  lateStudents: { studentId: string; studentName: string; classroomCode: string; date: Date; checkInAt: Date }[];
  dailyClassrooms: { date: Date; classroomId: string; classroomCode: string; students: number; checkIns: number; checkOuts: number; late: number }[];
}

type MutableCounts = SchoolEntrySummaryCounts & { studentsSeen: Set<string>; enrolledSeen: Set<string> };

function emptyCounts(): MutableCounts {
  return { students: 0, checkIns: 0, checkOuts: 0, late: 0, studentsSeen: new Set(), enrolledSeen: new Set() };
}

function dateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function groupFor(input: SchoolEntrySummaryInput, entry: SchoolEntrySummaryInput["entries"][number]): { key: string; label: string } {
  const date = new Date(`${dateKey(entry.date)}T00:00:00.000Z`);
  if (input.groupBy === "day") return { key: dateKey(date), label: new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeZone: "UTC" }).format(date) };
  if (input.groupBy === "week") {
    const monday = new Date(date);
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
    const sunday = new Date(monday);
    sunday.setUTCDate(sunday.getUTCDate() + 6);
    const selectedDays = [...new Set(input.weekdays?.length ? input.weekdays : [1, 2, 3, 4, 5])].sort((a, b) => a - b).map((day) => ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."][day]);
    return {
      key: dateKey(monday),
      label: `${new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", timeZone: "UTC" }).format(monday)}–${new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(sunday)} (${selectedDays.join(",")})`,
    };
  }
  if (input.groupBy === "month") {
    const monthKey = dateKey(date).slice(0, 7);
    return { key: monthKey, label: new Intl.DateTimeFormat("th-TH", { month: "long", year: "numeric", timeZone: "UTC" }).format(date) };
  }
  const term = input.terms.find(({ id }) => id === entry.termId);
  if (!term) return { key: dateKey(date), label: dateKey(date) };
  return input.groupBy === "term"
    ? { key: term.id, label: term.name }
    : { key: term.academicYearId, label: term.academicYearName };
}

function increment(counts: MutableCounts, studentId: string, entry: SchoolEntrySummaryInput["entries"][number]): void {
  if (entry.checkInAt) counts.checkIns += 1;
  if (entry.checkOutAt) counts.checkOuts += 1;
  if (entry.checkInAt && entry.isLate) counts.late += 1;
  counts.studentsSeen.add(studentId);
  counts.students = counts.studentsSeen.size;
}

export function summarizeSchoolEntries(input: SchoolEntrySummaryInput): SchoolEntrySummaryResult {
  const terms = new Map(input.terms.map((term) => [term.id, term]));
  const enrollmentByStudentTerm = new Map(input.enrollments.map((enrollment) => [`${enrollment.termId}:${enrollment.studentId}`, enrollment]));
  const totalCounts = emptyCounts();
  const rooms = new Map<string, MutableCounts & { classroomId: string; classroomCode: string; gradeLevel: string }>();
  const periods = new Map<string, MutableCounts & { key: string; label: string }>();
  const lateStudents: SchoolEntrySummaryResult["lateStudents"] = [];
  const dailyClassrooms = new Map<string, MutableCounts & { date: Date; classroomId: string; classroomCode: string }>();
  const weekdays = new Set(input.weekdays?.length ? input.weekdays : [1, 2, 3, 4, 5]);

  for (const enrollment of input.enrollments) {
    if (!terms.has(enrollment.termId)) continue;
    totalCounts.enrolledSeen.add(enrollment.studentId);
    const room = rooms.get(enrollment.classroomId) ?? {
      ...emptyCounts(), classroomId: enrollment.classroomId, classroomCode: enrollment.classroomCode, gradeLevel: enrollment.gradeLevel,
    };
    room.enrolledSeen.add(enrollment.studentId);
    rooms.set(enrollment.classroomId, room);
  }

  for (const entry of input.entries) {
    if (!terms.has(entry.termId) || (!entry.checkInAt && !entry.checkOutAt)) continue;
    if (input.groupBy === "week" && !weekdays.has(entry.date.getUTCDay())) continue;
    const enrollment = enrollmentByStudentTerm.get(`${entry.termId}:${entry.studentId}`);
    if (!enrollment) continue;
    if (entry.checkInAt && entry.isLate) {
      lateStudents.push({ studentId: entry.studentId, studentName: enrollment.studentName ?? "ไม่ระบุชื่อ", classroomCode: enrollment.classroomCode, date: entry.date, checkInAt: entry.checkInAt });
    }

    increment(totalCounts, entry.studentId, entry);
    const room = rooms.get(enrollment.classroomId)!;
    increment(room, entry.studentId, entry);
    rooms.set(enrollment.classroomId, room);

    const dailyKey = `${dateKey(entry.date)}:${enrollment.classroomId}`;
    const daily = dailyClassrooms.get(dailyKey) ?? { ...emptyCounts(), date: entry.date, classroomId: enrollment.classroomId, classroomCode: enrollment.classroomCode };
    increment(daily, entry.studentId, entry);
    dailyClassrooms.set(dailyKey, daily);

    const group = groupFor(input, entry);
    const period = periods.get(group.key) ?? { ...emptyCounts(), ...group };
    increment(period, entry.studentId, entry);
    periods.set(group.key, period);
  }

  const stripSet = <T extends MutableCounts>(value: T): Omit<T, "studentsSeen" | "enrolledSeen"> => {
    const counts = { ...value } as T;
    delete (counts as Partial<MutableCounts>).studentsSeen;
    delete (counts as Partial<MutableCounts>).enrolledSeen;
    return counts;
  };

  return {
    enrolledStudents: totalCounts.enrolledSeen.size,
    totals: stripSet(totalCounts),
    classrooms: [...rooms.values()].map((room) => ({ ...stripSet(room), enrolledStudents: room.enrolledSeen.size })).sort((a, b) => a.classroomCode.localeCompare(b.classroomCode, "th")),
    periods: [...periods.values()].map(stripSet),
    lateStudents: lateStudents.sort((a, b) => a.date.getTime() - b.date.getTime() || a.classroomCode.localeCompare(b.classroomCode, "th") || a.studentName.localeCompare(b.studentName, "th")),
    dailyClassrooms: [...dailyClassrooms.values()].map(stripSet).sort((a, b) => a.date.getTime() - b.date.getTime() || a.classroomCode.localeCompare(b.classroomCode, "th")),
  };
}
