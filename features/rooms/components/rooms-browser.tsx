"use client";

import RecordActions from "@/features/dashboard/components/record-actions";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Eye, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TooltipProvider } from "@/components/ui/tooltip";
import AcademicArchiveDialog from "@/features/academic-records/archive-dialog";
import RoomFormDialog from "./room-form-dialog";
import { DirectoryOverview, DirectoryToolbar } from "@/features/dashboard/components/directory-controls";
import MobileRecordCard from "@/features/dashboard/components/mobile-record-card";
import MascotEmptyState from "@/components/ui/mascot-empty-state";
import RecordPreviewDialog from "@/features/dashboard/components/record-preview-dialog";
import type { RoomRow } from "../types";

export default function RoomsBrowser({ rooms, canManage }: { rooms: RoomRow[]; canManage: boolean }): React.ReactNode {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "in-use" | "unused">("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<RoomRow | null>(null);
  const [viewing, setViewing] = useState<RoomRow | null>(null);
  const [deleting, setDeleting] = useState<RoomRow | null>(null);

  const inUse = rooms.filter((room) => room.offeringCount > 0).length;
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rooms.filter((room) => {
      if (filter !== "all" && (room.offeringCount > 0) !== (filter === "in-use")) return false;
      return !q || [room.code, room.name, room.building].some((value) => value?.toLowerCase().includes(q));
    });
  }, [rooms, query, filter]);

  function openCreate(): void {
    setEditing(null);
    setDialogOpen(true);
  }
  function openEdit(r: RoomRow): void {
    setEditing(r);
    setDialogOpen(true);
  }
  function handleSaved(): void {
    setDialogOpen(false);
    toast.success(editing ? "บันทึกการแก้ไขเรียบร้อย" : "เพิ่มห้องเรียบร้อย");
    router.refresh();
  }

  return (
    <TooltipProvider delayDuration={200}>
      <DirectoryOverview title="การใช้ห้องในภาคเรียนปัจจุบัน" unit="แห่ง" selected={filter} onSelect={setFilter}
        statuses={[
          { id: "in-use", label: "มีรายวิชาใช้ห้อง", value: inUse, tone: "blue" },
          { id: "unused", label: "ยังไม่มีรายวิชาใช้ห้อง", value: rooms.length - inUse, tone: "slate" },
        ]} />
      <div className="overflow-hidden rounded-2xl border border-line bg-card">
        <DirectoryToolbar title="รายการห้องและสถานที่" count={results.length} unit="แห่ง" label="ค้นหาห้อง"
          placeholder="รหัสห้อง ชื่อห้อง หรืออาคาร" value={query} onChange={setQuery}
          action={canManage && <Button className="min-h-11" onClick={openCreate}><Plus className="size-4" /> เพิ่มห้องหรือสถานที่</Button>} />

        {results.length > 0 ? (
          <>
          <div className="grid gap-3 bg-surface/60 p-3 lg:grid-cols-2 xl:hidden">
            {results.map((r) => <MobileRecordCard key={r.id} title={r.name ?? r.code} subtitle={`รหัส ${r.code}`}
              fields={[{ label: "อาคาร", value: r.building ?? "—" }, { label: "ความจุ", value: r.capacity === null ? "—" : `${r.capacity} คน` }, { label: "ใช้สอน", value: `${r.offeringCount} วิชา` }]}
              actions={<><Button variant="outline" size="sm" className="min-h-11" onClick={() => setViewing(r)}><Eye className="size-4" /> ดูข้อมูล</Button>{canManage && <><Button variant="outline" size="sm" className="min-h-11" onClick={() => openEdit(r)}><Pencil className="size-4" /> แก้ไข</Button><Button variant="ghost" size="sm" className="min-h-11 text-danger" onClick={() => setDeleting(r)}><Trash2 className="size-4" /> ลบ</Button></>}</>}
            />)}
          </div>
          <div className="hidden xl:block">
            <Table aria-label="รายการห้องและสถานที่" className="min-w-[660px] [&_td:first-child]:pl-5 [&_th:first-child]:pl-5 [&_td:last-child]:pr-5 [&_th:last-child]:pr-5">
              <TableHeader className="bg-surface-2">
                <TableRow>
                  <TableHead>รหัสห้อง</TableHead>
                  <TableHead>ชื่อห้อง</TableHead>
                  <TableHead>อาคาร</TableHead>
                  <TableHead>ความจุ</TableHead>
                  <TableHead>ใช้สอน</TableHead>
                  <TableHead className="text-right">จัดการ</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {results.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <Badge variant="secondary" className="tabular bg-brand-soft text-brand-ink">
                        {r.code}
                      </Badge>
                    </TableCell>
                    <TableCell className="max-w-72 wrap-anywhere whitespace-normal text-sm font-semibold text-ink-strong">{r.name ?? "—"}</TableCell>
                    <TableCell className="max-w-44 wrap-anywhere whitespace-normal text-sm text-muted">{r.building ?? "—"}</TableCell>
                    <TableCell className="tabular text-[13.5px] text-ink">{r.capacity === null ? "—" : `${r.capacity} คน`}</TableCell>
                    <TableCell>
                      {r.offeringCount > 0 ? (
                        <span className="tabular text-[13.5px] text-ink">{r.offeringCount} วิชา</span>
                      ) : (
                        <span className="text-sm text-muted">ยังไม่มีรายวิชาใช้</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right"><RecordActions name={r.code} onView={() => setViewing(r)} onEdit={canManage ? () => openEdit(r) : undefined} onDelete={canManage ? () => setDeleting(r) : undefined} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          </>
        ) : (
          <MascotEmptyState pose="settings" className="m-4 xl:flex-1"
            title={rooms.length === 0 ? "ยังไม่มีห้องหรือสถานที่" : "ไม่พบห้องที่ค้นหา"}
            description={rooms.length === 0 ? "เพิ่มห้องหรือสถานที่เพื่อใช้จัดตารางเรียน" : "ลองเปลี่ยนคำค้นหาหรือล้างตัวกรอง"}
            action={rooms.length > 0 && <Button variant="outline" onClick={() => { setQuery(""); setFilter("all"); }}>ล้างตัวกรอง</Button>} />
        )}

        <RoomFormDialog open={dialogOpen} room={editing} onClose={() => setDialogOpen(false)} onSaved={handleSaved} />
        {viewing && <RecordPreviewDialog open title={viewing.name ?? viewing.code} subtitle={`รหัสห้อง ${viewing.code}`} fields={[{ label: "อาคาร", value: viewing.building ?? "—" }, { label: "ความจุ", value: viewing.capacity === null ? "—" : `${viewing.capacity} คน` }, { label: "รายวิชาที่ใช้ห้องนี้", value: `${viewing.offeringCount} วิชา` }]} onClose={() => setViewing(null)} onEdit={canManage ? () => { const room = viewing; setViewing(null); openEdit(room); } : undefined} />}

        {deleting && <AcademicArchiveDialog kind="room" id={deleting.id} label={deleting.name ?? deleting.code} onClose={() => setDeleting(null)} />}
      </div>
    </TooltipProvider>
  );
}
