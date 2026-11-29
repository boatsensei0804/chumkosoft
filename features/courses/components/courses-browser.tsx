"use client";

import RecordActions from "@/features/dashboard/components/record-actions";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Eye, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import AcademicArchiveDialog from "@/features/academic-records/archive-dialog";
import PaginationBar from "@/components/ui/pagination-bar";
import CourseFormDialog from "./course-form-dialog";
import { DirectoryOverview, DirectoryToolbar } from "@/features/dashboard/components/directory-controls";
import MobileRecordCard from "@/features/dashboard/components/mobile-record-card";
import MascotEmptyState from "@/components/ui/mascot-empty-state";
import RecordPreviewDialog from "@/features/dashboard/components/record-preview-dialog";
import { useListParams } from "@/features/dashboard/hooks/use-list-params";
import type { CourseStatus, CourseSummary } from "../types";
import type { Paginated } from "@/types/pagination";

interface CoursesBrowserProps {
  page: Paginated<CourseSummary>;
  query: string;
  status: CourseStatus;
  stats: { total: number; open: number };
  canManage: boolean;
}

export default function CoursesBrowser({ page, query, status, stats, canManage }: CoursesBrowserProps): React.ReactNode {
  const router = useRouter();
  const { navigate, isPending } = useListParams("/dashboard/courses", { q: query, page: page.page, filter: status });
  const [draft, setDraft] = useState({ query, value: query });
  if (draft.query !== query) setDraft({ query, value: query });
  const search = draft.query === query ? draft.value : query;
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<CourseSummary | null>(null);
  const [viewing, setViewing] = useState<CourseSummary | null>(null);
  const [deleting, setDeleting] = useState<CourseSummary | null>(null);

  useEffect(() => () => clearTimeout(searchTimer.current), []);

  function updateSearch(value: string): void {
    setDraft({ query, value });
    clearTimeout(searchTimer.current);
    if (value.trim() !== query) {
      searchTimer.current = setTimeout(() => navigate({ q: value, page: 1 }), 350);
    }
  }

  function selectStatus(filter: CourseStatus): void {
    clearTimeout(searchTimer.current);
    navigate({ q: search, filter, page: 1 });
  }

  function clearFilters(): void {
    clearTimeout(searchTimer.current);
    setDraft({ query, value: "" });
    navigate({ q: "", filter: "all", page: 1 });
  }

  const courses = page.rows;

  function openCreate(): void {
    setEditing(null);
    setDialogOpen(true);
  }

  function openEdit(course: CourseSummary): void {
    setEditing(course);
    setDialogOpen(true);
  }

  function handleSaved(): void {
    setDialogOpen(false);
    toast.success(editing ? "บันทึกการแก้ไขเรียบร้อย" : "เพิ่มรายวิชาเรียบร้อย");
    router.refresh();
  }


  return (
    <TooltipProvider delayDuration={200}>
      <DirectoryOverview title="สถานะรายวิชาในภาคเรียนปัจจุบัน" unit="วิชา" selected={status} onSelect={selectStatus}
        statuses={[
          { id: "open", label: "เปิดสอนแล้ว", value: stats.open, tone: "success" },
          { id: "unopened", label: "ยังไม่เปิดสอน", value: stats.total - stats.open, tone: "slate" },
        ]} />
      <div className="overflow-hidden rounded-2xl border border-line bg-card">
        <DirectoryToolbar title="รายการรายวิชา" count={page.total} unit="วิชา" label="ค้นหารายวิชา"
          placeholder="รหัสหรือชื่อวิชา" value={search} onChange={updateSearch}
          action={canManage && <Button className="min-h-11" onClick={openCreate}><Plus className="size-4" /> เพิ่มรายวิชา</Button>} />

        {courses.length > 0 ? (
          <>
          <div aria-busy={isPending} className={cn("grid gap-3 bg-surface/60 p-3 lg:grid-cols-2 xl:hidden", isPending && "opacity-60")}>
            {courses.map((c) => <MobileRecordCard key={c.id} title={c.name} subtitle={`รหัส ${c.code}`}
              fields={[{ label: "หน่วยกิต", value: c.credits ?? "—" }, { label: "เปิดสอน", value: `${c.offeringsCount} ห้อง` }]}
              actions={<><Button variant="outline" size="sm" className="min-h-11" onClick={() => setViewing(c)}><Eye className="size-4" /> ดูข้อมูล</Button>{canManage && <><Button variant="outline" size="sm" className="min-h-11" onClick={() => openEdit(c)}><Pencil className="size-4" /> แก้ไข</Button><Button variant="ghost" size="sm" className="min-h-11 text-danger" onClick={() => setDeleting(c)}><Trash2 className="size-4" /> ลบ</Button></>}</>}
            />)}
          </div>
          <div aria-busy={isPending} className={cn("hidden motion-safe:transition-opacity xl:block", isPending && "opacity-60")}>
            <Table aria-label="รายการรายวิชา" className="min-w-[640px] [&_td:first-child]:pl-5 [&_th:first-child]:pl-5 [&_td:last-child]:pr-5 [&_th:last-child]:pr-5">
              <TableHeader className="bg-surface-2">
                <TableRow>
                  <TableHead>รหัสวิชา</TableHead>
                  <TableHead>ชื่อรายวิชา</TableHead>
                  <TableHead>หน่วยกิต</TableHead>
                  <TableHead>เปิดสอน</TableHead>
                  <TableHead className="text-right">จัดการ</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {courses.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>
                      <Badge variant="secondary" className="tabular bg-brand-soft text-brand-ink">
                        {c.code}
                      </Badge>
                    </TableCell>
                    <TableCell className="max-w-80 wrap-anywhere whitespace-normal text-sm font-semibold text-ink-strong">{c.name}</TableCell>
                    <TableCell className="tabular text-[13.5px] text-ink">{c.credits ?? "—"}</TableCell>
                    <TableCell>
                      {c.offeringsCount > 0 ? (
                        <span className="tabular text-[13.5px] text-ink">{c.offeringsCount} ห้อง</span>
                      ) : (
                        <span className="text-[13px] text-faint">ยังไม่เปิด</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right"><RecordActions name={c.name} onView={() => setViewing(c)} onEdit={canManage ? () => openEdit(c) : undefined} onDelete={canManage ? () => setDeleting(c) : undefined} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          </>
        ) : (
          <MascotEmptyState pose="learning" className="m-4 xl:flex-1"
            title={stats.total > 0 ? "ไม่พบรายวิชาในรายการนี้" : "ยังไม่มีรายวิชา"}
            description={stats.total > 0 ? "ลองเปลี่ยนคำค้นหาหรือล้างตัวกรอง" : "เพิ่มรายวิชาแรกเพื่อจัดหลักสูตรของโรงเรียน"}
            action={stats.total > 0 && <Button variant="outline" onClick={clearFilters}>ล้างตัวกรอง</Button>} />
        )}

        <PaginationBar
          page={page.page}
          pageCount={page.pageCount}
          total={page.total}
          pageSize={page.pageSize}
          disabled={isPending || search.trim() !== query}
          onPageChange={(p) => navigate({ page: p })}
        />

        <CourseFormDialog open={dialogOpen} course={editing} onClose={() => setDialogOpen(false)} onSaved={handleSaved} />
        {viewing && <RecordPreviewDialog open title={viewing.name} subtitle={`รหัสวิชา ${viewing.code}`} fields={[{ label: "หน่วยกิต", value: viewing.credits ?? "—" }, { label: "ห้องที่เปิดสอน", value: `${viewing.offeringsCount} ห้อง` }, { label: "คำอธิบาย", value: viewing.description ?? "—" }]} onClose={() => setViewing(null)} onEdit={canManage ? () => { const course = viewing; setViewing(null); openEdit(course); } : undefined} />}

        {deleting && <AcademicArchiveDialog kind="course" id={deleting.id} label={deleting.name} onClose={() => setDeleting(null)} />}
      </div>
    </TooltipProvider>
  );
}
