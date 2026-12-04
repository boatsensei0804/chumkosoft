import Link from "next/link";
import { ArrowRight, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isTrashKind, parseArchiveParent, trashHref, trashKinds, type ArchivedRecord, type TrashKind } from "@/features/settings/admin-records";
import { AdminAccountDialog, BulkTrashButton, LinkedTrashButton, RecordActionButton, TrashFileCleanupButton } from "@/features/settings/components/admin-record-controls";
import { listAdminAccounts, listArchivedRecords, trashPageSize } from "@/features/settings/services/admin-records-service";
import { countLinkedFileCleanup } from "@/features/settings/services/linked-trash-service";
import { parsePage } from "@/types/pagination";

const previewSize = 5;
const kinds = Object.keys(trashKinds).filter(isTrashKind);
const formatDate = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });

export interface AdminRecordsFilters { kind?: string; page?: string; parent?: string }

export default async function AdminRecordsWorkspace({ actorId, params }: {
  actorId: string;
  params: AdminRecordsFilters;
}): Promise<React.ReactNode> {
  const kind = isTrashKind(params.kind) ? params.kind : null;
  const page = Math.min(100000, parsePage(params.page));
  const parent = kind ? parseArchiveParent(params.parent, kind) : undefined;
  const [accounts, archived, groups, pendingFiles] = await Promise.all([
    listAdminAccounts(),
    kind ? listArchivedRecords(kind, page, parent) : [],
    kind ? [] : Promise.all(kinds.map(async (category) => ({
      kind: category, rows: await listArchivedRecords(category, 1, undefined, previewSize),
    }))),
    countLinkedFileCleanup(),
  ]);
  const populated = groups.filter(({ rows }) => rows.length > 0);
  const trashUrl = (nextPage?: number) => trashHref(kind ?? "all", parent ? `${parent.kind}:${parent.id}` : undefined, nextPage);
  const activeAccounts = accounts.filter((account) => account.isActive).length;
  return (
    <div className="space-y-4">
      <nav aria-label="บัญชีและถังขยะ" className="flex flex-wrap gap-2">
        <Button asChild variant="outline" className="min-h-11"><Link href="#admin-accounts">บัญชีแอดมิน</Link></Button>
        <Button asChild variant="outline" className="min-h-11"><Link href="#trash">ถังขยะ</Link></Button>
      </nav>
      <section id="trash" className="scroll-mt-24 rounded-2xl border border-line bg-card">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-ink"><Trash2 className="size-5" aria-hidden="true" /></span>
            <div>
              <h2 className="text-lg font-bold text-ink-strong">{kind ? trashKinds[kind] : "รายการในถังขยะ"}</h2>
              <p className="mt-1 text-sm text-muted">เปิดตรวจแต่ละรายการเพื่อดูข้อมูลที่เกี่ยวข้องก่อนลบ</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {kind && <Button asChild variant="outline" className="min-h-11"><Link href={trashHref("all")}>กลับไปทุกหมวด</Link></Button>}
            {!kind && populated.length > 0 && <BulkTrashButton scope="all" />}
            {kind && !parent && archived.length > 0 && <BulkTrashButton key={kind} scope={kind} />}
          </div>
        </header>
        {pendingFiles > 0 && <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-warning-soft px-4 py-3 text-sm sm:px-5">
          <p>มีไฟล์ที่ยังลบไม่สำเร็จจาก {pendingFiles.toLocaleString("th-TH")} ชุด</p>
          <TrashFileCleanupButton />
        </div>}
        {kind ? (
          <div className="px-4 py-3 sm:px-5">
            {parent && <div className="mb-3 flex flex-wrap items-baseline gap-3 text-sm">
              <p className="text-muted">แสดงรายการที่อ้างอิงกับ{trashKinds[parent.kind]}</p>
              <Link href={trashHref(kind)} className="font-medium text-brand-ink underline">ดูทั้งหมวด</Link>
            </div>}
            <TrashRows kind={kind} rows={archived.slice(0, trashPageSize)} />
            {!archived.length && <p className="py-3 text-sm text-muted">ไม่มีรายการในหน้านี้</p>}
            {(page > 1 || archived.length > trashPageSize) && (
              <nav aria-label="หน้ารายการถังขยะ" className="mt-4 flex flex-wrap items-center gap-2">
                {page > 1 && <Button asChild variant="outline"><Link href={trashUrl(page - 1)}>ก่อนหน้า</Link></Button>}
                <span className="text-sm text-muted">หน้า {page}</span>
                {archived.length > trashPageSize && <Button asChild variant="outline"><Link href={trashUrl(page + 1)}>ถัดไป</Link></Button>}
              </nav>
            )}
          </div>
        ) : populated.length ? (
          <>
            {populated.length > 1 && (
              <nav aria-label="ข้ามไปยังหมวดข้อมูล" className="flex flex-wrap gap-x-4 gap-y-1 border-b border-line bg-surface px-4 py-2 sm:px-5">
                {populated.map(({ kind }) => (
                  <Link key={kind} href={`#trash-kind-${kind}`} className="inline-flex min-h-10 items-center text-sm font-semibold text-brand-ink hover:underline">{trashKinds[kind]}</Link>
                ))}
              </nav>
            )}
            <div className="divide-y divide-line">
              {populated.map(({ kind, rows }) => (
                <section id={`trash-kind-${kind}`} key={kind} className="scroll-mt-24 px-4 py-4 sm:px-5">
                  <header className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-ink-strong">{trashKinds[kind]}</h3>
                    <div className="flex flex-wrap items-center gap-2">
                      {rows.length > previewSize && <Button asChild variant="ghost" className="min-h-11">
                        <Link href={trashHref(kind)}>ดูทั้งหมวด <ArrowRight aria-hidden="true" /></Link>
                      </Button>}
                      <BulkTrashButton scope={kind} />
                    </div>
                  </header>
                  <TrashRows kind={kind} rows={rows.slice(0, previewSize)} />
                </section>
              ))}
            </div>
          </>
        ) : <p className="px-4 py-5 text-sm text-muted sm:px-5">ถังขยะว่าง</p>}
      </section>
      <section id="admin-accounts" className="scroll-mt-24 rounded-2xl border border-line bg-card p-4 sm:p-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-base font-bold text-ink-strong">บัญชีผู้ดูแลระบบ</h2><p className="mt-1 text-sm text-muted">เปิดใช้งาน {activeAccounts} จาก {accounts.length} บัญชี</p></div>
          <AdminAccountDialog />
        </header>
        <ul className="mt-3 divide-y divide-line">
          {accounts.map((account) => (
            <li key={account.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="break-all font-medium text-ink">{account.email}</p>
                <p className="text-xs text-muted">{account.isActive ? "เปิดใช้งาน" : "ปิดใช้งาน"}{account.id === actorId ? " · บัญชีของคุณ" : ""}</p>
              </div>
              {account.id !== actorId && <div className="flex flex-wrap gap-2">
                <AdminAccountDialog account={account} />
                <RecordActionButton change={account.isActive ? "disable" : "enable"} id={account.id} item={account.email} />
                <RecordActionButton change="archive" id={account.id} item={account.email} />
              </div>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function TrashRows({ kind, rows }: { kind: TrashKind; rows: ArchivedRecord[] }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map((item) => (
        <li key={item.id} className="grid items-start gap-3 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
          <div className="min-w-0">
            <p className="wrap-anywhere font-medium text-ink">{item.label}</p>
            {item.deletedAt && <time dateTime={item.deletedAt.toISOString()} className="text-xs text-muted">ย้ายลงถังขยะ {formatDate.format(item.deletedAt)}</time>}
          </div>
          <div className="flex flex-wrap gap-2">
            {kind === "admin" && <RecordActionButton change="restore" id={item.id} item={item.label} />}
            <LinkedTrashButton kind={kind} id={item.id} item={item.label} />
          </div>
        </li>
      ))}
    </ul>
  );
}
