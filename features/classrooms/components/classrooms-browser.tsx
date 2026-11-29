"use client";

import RecordActions from "@/features/dashboard/components/record-actions";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, ArrowRight, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TooltipProvider } from "@/components/ui/tooltip";
import AcademicArchiveDialog from "@/features/academic-records/archive-dialog";
import ClassroomFormDialog from "./classroom-form-dialog";
import { DirectoryOverview, DirectoryToolbar } from "@/features/dashboard/components/directory-controls";
import MobileRecordCard from "@/features/dashboard/components/mobile-record-card";
import MascotEmptyState from "@/components/ui/mascot-empty-state";
import type { ClassroomRow, TeacherOption } from "../types";

interface ClassroomsBrowserProps {
  classrooms: ClassroomRow[];
  teachers: TeacherOption[];
  canManage: boolean;
}

export default function ClassroomsBrowser({ classrooms, teachers, canManage }: ClassroomsBrowserProps): React.ReactNode {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [advisorFilter, setAdvisorFilter] = useState<"all" | "assigned" | "unassigned">("all");
  const [grade, setGrade] = useState("");
  const [emptyOnly, setEmptyOnly] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ClassroomRow | null>(null);
  const [deleting, setDeleting] = useState<ClassroomRow | null>(null);

  const grades = Array.from(new Set(classrooms.map((room) => room.gradeLevel).filter(Boolean)));
  const assigned = classrooms.filter((room) => room.advisors.length > 0).length;
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return classrooms.filter((room) => {
      if (advisorFilter !== "all" && (room.advisors.length > 0) !== (advisorFilter === "assigned")) return false;
      if (grade && room.gradeLevel !== grade) return false;
      if (emptyOnly && room.studentCount > 0) return false;
      return !q || room.code.toLowerCase().includes(q) ||
        room.gradeLevel.toLowerCase().includes(q) ||
        room.advisors.some((advisor) => advisor.name.toLowerCase().includes(q));
    });
  }, [classrooms, query, advisorFilter, grade, emptyOnly]);

  function openCreate(): void {
    setEditing(null);
    setDialogOpen(true);
  }

  function openEdit(c: ClassroomRow): void {
    setEditing(c);
    setDialogOpen(true);
  }

  function handleSaved(): void {
    setDialogOpen(false);
    toast.success(editing ? "บันทึกการแก้ไขเรียบร้อย" : "เพิ่มห้องเรียนเรียบร้อย");
    router.refresh();
  }


  return (
    <TooltipProvider delayDuration={200}>
      <DirectoryOverview title="ห้องเรียนในปีการศึกษาปัจจุบัน" unit="ห้อง" selected={advisorFilter} onSelect={setAdvisorFilter}
        statuses={[
          { id: "assigned", label: "มีครูที่ปรึกษา", value: assigned, tone: "success" },
          { id: "unassigned", label: "ยังไม่มีครูที่ปรึกษา", value: classrooms.length - assigned, tone: "warning" },
        ]} />
      <div className="overflow-hidden rounded-2xl border border-line bg-card">
        <DirectoryToolbar title="รายชื่อห้องเรียน" count={results.length} unit="ห้อง" label="ค้นหาห้องเรียน"
          placeholder="รหัสห้อง ระดับชั้น หรือชื่อครูที่ปรึกษา" value={query} onChange={setQuery}
          action={canManage && <Button className="min-h-11" onClick={openCreate}><Plus className="size-4" /> เพิ่มห้องเรียน</Button>}
          filters={<>
            <select aria-label="ระดับชั้น" value={grade} onChange={(event) => setGrade(event.target.value)}
              className="min-h-11 w-full min-w-0 rounded-xl border border-line bg-card px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-brand sm:w-auto sm:max-w-56">
              <option value="">ทุกระดับชั้น</option>
              {grades.map((level) => <option key={level} value={level}>{level}</option>)}
            </select>
            <label className="inline-flex min-h-11 w-fit cursor-pointer items-center gap-2 px-2 text-sm text-ink">
              <input type="checkbox" checked={emptyOnly} onChange={(event) => setEmptyOnly(event.target.checked)} className="size-4 accent-brand" />
              ยังไม่มีนักเรียน
            </label>
          </>} />

        {results.length > 0 ? (
          <>
          <div className="grid gap-3 bg-surface/60 p-3 lg:grid-cols-2 xl:hidden">
            {results.map((c) => <MobileRecordCard key={c.id}
              title={c.code} subtitle={c.gradeLevel}
              fields={[{ label: "ครูที่ปรึกษา", value: c.advisors.map((a) => a.name).join(", ") || "ยังไม่กำหนด" }, { label: "นักเรียน / วิชา", value: `${c.studentCount} คน · ${c.offeringCount} วิชา` }]}
              actions={<><Button asChild variant="outline" size="sm" className="min-h-11"><Link href={`/dashboard/classrooms/${c.id}`}><ArrowRight className="size-4" /> ดูข้อมูล</Link></Button>{canManage && <><Button variant="outline" size="sm" className="min-h-11" onClick={() => openEdit(c)}><Pencil className="size-4" /> แก้ไข</Button><Button variant="ghost" size="sm" className="min-h-11 text-danger" onClick={() => setDeleting(c)}><Trash2 className="size-4" /> ลบ</Button></>}</>}
            />)}
          </div>
          <div className="hidden xl:block">
            <Table aria-label="รายชื่อห้องเรียน" className="min-w-[680px] [&_td:first-child]:pl-5 [&_th:first-child]:pl-5 [&_td:last-child]:pr-5 [&_th:last-child]:pr-5">
              <TableHeader className="bg-surface-2">
                <TableRow>
                  <TableHead>ห้องเรียน</TableHead>
                  <TableHead>ครูที่ปรึกษา</TableHead>
                  <TableHead>นักเรียน</TableHead>
                  <TableHead>รายวิชา</TableHead>
                  <TableHead className="text-right">จัดการ</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {results.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>
                      <Link href={`/dashboard/classrooms/${c.id}`} className="group flex w-fit items-center gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-brand">
                        <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-brand-soft text-brand-ink">
                          <Users className="size-[19px]" />
                        </span>
                        <span>
                          <span className="block wrap-anywhere whitespace-normal text-[14px] font-semibold text-ink-strong group-hover:text-brand-ink">{c.code}</span>
                          <span className="block text-[12.5px] text-muted">{c.gradeLevel}</span>
                        </span>
                      </Link>
                    </TableCell>
                    <TableCell className="max-w-64 wrap-anywhere whitespace-normal">
                      {c.advisors.length > 0 ? (
                        <span className="text-[13.5px] text-ink">{c.advisors.map((a) => a.name).join(", ")}</span>
                      ) : (
                        <span className="text-[13px] text-faint">ยังไม่กำหนด</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <span className="tabular text-[13.5px] text-ink">{c.studentCount}</span>
                      <span className="text-[12.5px] text-muted"> คน</span>
                    </TableCell>
                    <TableCell>
                      <span className="tabular text-[13.5px] text-ink">{c.offeringCount}</span>
                      <span className="text-[12.5px] text-muted"> วิชา</span>
                    </TableCell>
                    <TableCell className="text-right"><RecordActions name={c.code} href={`/dashboard/classrooms/${c.id}`} onEdit={canManage ? () => openEdit(c) : undefined} onDelete={canManage ? () => setDeleting(c) : undefined} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          </>
        ) : (
          <MascotEmptyState pose="learning" className="m-4 xl:flex-1"
            title={classrooms.length === 0 ? "ยังไม่มีห้องเรียนในปีการศึกษานี้" : "ไม่พบห้องเรียนที่ค้นหา"}
            description={classrooms.length === 0 ? "เพิ่มห้องเรียนแรก แล้วกำหนดครูที่ปรึกษาและนักเรียน" : "ลองเปลี่ยนคำค้นหาหรือล้างตัวกรอง"}
            action={classrooms.length > 0 && <Button variant="outline" onClick={() => { setQuery(""); setAdvisorFilter("all"); setGrade(""); setEmptyOnly(false); }}>ล้างตัวกรอง</Button>} />
        )}

        <ClassroomFormDialog open={dialogOpen} classroom={editing} teachers={teachers} onClose={() => setDialogOpen(false)} onSaved={handleSaved} />

        {deleting && <AcademicArchiveDialog kind="classroom" id={deleting.id} label={deleting.code} onClose={() => setDeleting(null)} />}
      </div>
    </TooltipProvider>
  );
}
