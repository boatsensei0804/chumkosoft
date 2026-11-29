import Link from "next/link";
import { Button } from "@/components/ui/button";
import { isTrashKind, parseArchiveParent, trashHref, trashKinds } from "@/features/settings/admin-records";
import { AdminAccountDialog, BulkTrashButton, RecordActionButton } from "@/features/settings/components/admin-record-controls";
import { listAdminAccounts, listArchivedRecords, trashPageSize } from "@/features/settings/services/admin-records-service";
import { parsePage } from "@/types/pagination";

const formatDate = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });

export interface AdminRecordsFilters { kind?: string; page?: string; parent?: string }

export default async function AdminRecordsWorkspace({ actorId, params }: {
  actorId: string;
  params: AdminRecordsFilters;
}): Promise<React.ReactNode> {
  const kind = isTrashKind(params.kind) ? params.kind : "course";
  const page = Math.min(100000, parsePage(params.page));
  const parent = parseArchiveParent(params.parent, kind);
  const [accounts, archived] = await Promise.all([listAdminAccounts(), listArchivedRecords(kind, page, parent)]);
  const trashUrl = (nextPage?: number) => trashHref(kind, parent ? `${parent.kind}:${parent.id}` : undefined, nextPage);
  const activeAccounts = accounts.filter((account) => account.isActive).length;
  return (
    <div className="space-y-4">
      <nav aria-label="บัญชีและถังขยะ" className="flex flex-wrap gap-2">
        <Button asChild variant="outline" className="min-h-11"><Link href="#admin-accounts">บัญชีแอดมิน</Link></Button>
        <Button asChild variant="outline" className="min-h-11"><Link href="#trash">ถังขยะ</Link></Button>
      </nav>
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
                <RecordActionButton operation={{ change: account.isActive ? "disable" : "enable" }} id={account.id} item={account.email} />
                <RecordActionButton operation={{ change: "archive" }} id={account.id} item={account.email} />
              </div>}
            </li>
          ))}
        </ul>
      </section>
      <section id="trash" className="scroll-mt-24 rounded-2xl border border-line bg-card p-4 sm:p-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-ink-strong">รายการในถังขยะ</h2>
            <p className="mt-1 text-sm text-muted">ระบบเก็บรายการที่ยังเชื่อมกับประวัติหรือข้อมูลที่ใช้งานอยู่</p>
          </div>
          <BulkTrashButton scope="all" />
        </header>
        <div className="my-4 flex flex-wrap items-end justify-between gap-3">
          <form action="/dashboard/settings#trash" className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="section" value="administration" />
            <label className="grid gap-1 text-sm font-medium text-ink">
              หมวดข้อมูล
              <select name="kind" key={kind} defaultValue={kind} className="min-h-11 rounded-lg border border-line bg-card px-3 text-ink">
                {Object.entries(trashKinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <Button type="submit" variant="outline" className="min-h-11">ดูหมวดนี้</Button>
          </form>
          {!parent && archived.length > 0 && <BulkTrashButton key={kind} scope={kind} />}
        </div>
        {parent && <div className="my-3 flex flex-wrap items-center gap-3 text-sm">
          <p className="text-muted">กำลังแสดงเฉพาะรายการที่อ้างอิงกับ{trashKinds[parent.kind]}</p>
          <Link href={trashHref(kind)} className="font-medium text-brand-ink underline">ดูทั้งหมด</Link>
        </div>}
        <ul className="divide-y divide-line">
          {archived.slice(0, trashPageSize).map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0"><p className="wrap-anywhere font-medium text-ink">{item.label}</p>
                {item.deletedAt && <time dateTime={item.deletedAt.toISOString()} className="text-xs text-muted">ลบเมื่อ {formatDate.format(item.deletedAt)}</time>}
              </div>
              <div className="flex flex-wrap gap-2">
                {kind === "admin" && <RecordActionButton operation={{ change: "restore" }} id={item.id} item={item.label} />}
                <RecordActionButton operation={{ purge: kind }} id={item.id} item={item.label} />
              </div>
            </li>
          ))}
        </ul>
        {!archived.length && <p className="rounded-xl bg-surface p-4 text-sm text-muted">ไม่มีรายการในหน้านี้</p>}
        {(page > 1 || archived.length > trashPageSize) && (
          <nav aria-label="หน้ารายการถังขยะ" className="mt-4 flex flex-wrap items-center gap-2">
            {page > 1 && <Button asChild variant="outline"><Link href={trashUrl(page - 1)}>ก่อนหน้า</Link></Button>}
            <span className="text-sm text-muted">หน้า {page}</span>
            {archived.length > trashPageSize && <Button asChild variant="outline"><Link href={trashUrl(page + 1)}>ถัดไป</Link></Button>}
          </nav>
        )}
      </section>
    </div>
  );
}
