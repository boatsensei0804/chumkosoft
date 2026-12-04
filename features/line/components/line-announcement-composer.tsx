"use client";

import { useEffect, useState, useTransition, type ChangeEvent } from "react";
import Image from "next/image";
import { announcementImagePath, ANNOUNCEMENT_IMAGE_TYPES, DEFAULT_IMAGE_ANNOUNCEMENT_TITLE, MAX_ANNOUNCEMENT_IMAGE_BYTES } from "@/features/line/announcement-image";
import { useRouter } from "next/navigation";
import { CheckCircle2, Megaphone, Send, Trash2, ImagePlus, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { checkLineAnnouncementStatusAction, retryLineAnnouncementAction, previewLineAudienceAction, deleteLineAnnouncementAction } from "@/features/line/announcement-actions";
import { announcementText } from "@/features/line/announcement-text";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import MascotEmptyState from "@/components/ui/mascot-empty-state";
import AnnouncementAudiencePicker from "./announcement-audience-picker";
import type { AnnouncementAudience, AudienceOptions } from "@/features/line/announcement-audience";
import type { AnnouncementResult } from "@/features/line/services/line-announcements";
import type { LineAnnouncementKind } from "@prisma/client";

interface HistoryItem {
  id: string;
  kind: LineAnnouncementKind;
  title: string;
  body: string;
  imageId?: string | null;
  recipientCount: number;
  accepted: number;
  failed: boolean;
  errorCode: string | null;
  createdAt: string;
  retryExpired: boolean;
}

function failureLabel(code: string | null): string {
  if (code === "SENDING_PAUSED") return "พักการส่ง LINE อยู่";
  if (code === "HTTP_401") return "LINE ปฏิเสธโทเคน (401)";
  if (code === "HTTP_403") return "โทเคนไม่มีสิทธิ์ส่ง (403)";
  if (code === "HTTP_429") return "โควตาหรืออัตราส่ง LINE เต็ม";
  if (code === "NETWORK_ERROR") return "เครือข่ายขัดข้อง";
  if (code === "HTTP_400") return "คำขอไม่ถูกต้อง";
  return code ? `LINE ตอบ ${code}` : "รอส่งต่อ";
}

export default function LineAnnouncementComposer({ recipientCount, configured, history, audienceOptions, sendingEnabled = true }: { sendingEnabled?: boolean; recipientCount: number; configured: boolean; history: HistoryItem[]; audienceOptions: AudienceOptions }): React.ReactNode {
  const router = useRouter();
  const [audience, setAudience] = useState<AnnouncementAudience>({ mode: "all" });
  const [audiencePreview, setAudiencePreview] = useState<{ count: number; fingerprint: string; labels: string[] } | null>(null);
  const [preparing, setPreparing] = useState(false);
  const selectedCount = audiencePreview?.count ?? 0;
  const audienceValid = !("ids" in audience) || audience.ids.length > 0;
  const [imageOnly, setImageOnly] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageError, setImageError] = useState("");
  useEffect(() => () => { if (imageUrl) URL.revokeObjectURL(imageUrl); }, [imageUrl]);

  function chooseImage(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    if (!ANNOUNCEMENT_IMAGE_TYPES.includes(file.type as typeof ANNOUNCEMENT_IMAGE_TYPES[number]) || file.size === 0 || file.size > MAX_ANNOUNCEMENT_IMAGE_BYTES) {
      setImageError("เลือกรูป JPG, PNG หรือ WebP ขนาดไม่เกิน 3 MB"); return;
    }
    setImageFile(file); setImageUrl(URL.createObjectURL(file)); setImageError("");
  }
  function clearImage(): void { setImageFile(null); setImageUrl(null); setImageError(""); }
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [reviewOpen, setReviewOpen] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [deleting, setDeleting] = useState<HistoryItem | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [viewing, setViewing] = useState<HistoryItem | null>(null);
  const [historyQuery, setHistoryQuery] = useState("");
  const [onlyIncomplete, setOnlyIncomplete] = useState(false);
  const visibleHistory = history.filter((item) => item.title.includes(historyQuery.trim()) && (!onlyIncomplete || (item.kind === "NEWS" && item.accepted < item.recipientCount)));
  const [confirmed, setConfirmed] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [sendError, setSendError] = useState("");
  const [sendStatus, setSendStatus] = useState("");
  const [checkingStatus, startStatusCheck] = useTransition();
  const [pending, startTransition] = useTransition();
  const preview = announcementText("NEWS", title.trim(), body.trim());
  const valid = !imageError && title.trim().length <= 120 && (imageOnly
    ? imageFile !== null
    : title.trim().length > 0 && body.trim().length > 0 && body.trim().length <= 3000 && preview.length <= 5000);

  function submit(): void {
    if (!confirmed || !valid || pending || !audiencePreview) return;
    setSendError("");
    setSendStatus("");
    startTransition(async () => {
      const attachment = new FormData();
      if (imageFile) attachment.set("image", imageFile);
      attachment.set("announcement", JSON.stringify({ requestKey, title, body: imageOnly ? "" : body, expectedRecipients: audiencePreview.count, audience, expectedRecipientFingerprint: audiencePreview.fingerprint }));
      let result: AnnouncementResult;
      let transportStatus: number | undefined;
      try {
        const response = await fetch("/api/line/announcements", { method: "POST", body: attachment });
        if (response.redirected) {
          setSendError("เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่แล้วตรวจรายการส่งล่าสุด");
          setConfirmed(false);
          return;
        }
        transportStatus = response.status;
        result = await response.json();
        if (typeof result?.message !== "string" || typeof result.ok !== "boolean") throw new Error("Invalid announcement response");
        if (response.status >= 500) {
          setConfirmed(false);
          setSendError(`${result.message} (HTTP ${response.status})`);
          return;
        }
      } catch {
        // The request may have reached LINE. Keep the draft and its retry key.
        setConfirmed(false);
        setSendError(transportStatus === 413
          ? "เซิร์ฟเวอร์ไม่รับไฟล์ขนาดนี้ (HTTP 413) กรุณากลับไปเลือกรูปที่เล็กลง"
          : `ยังยืนยันผลการส่งไม่ได้${transportStatus ? ` (HTTP ${transportStatus})` : ""} กรุณาตรวจรายการส่งล่าสุดก่อนลองอีกครั้ง`);
        return;
      }
      setFeedback(result.message);
      setReviewOpen(false);
      setConfirmed(false);
      if (result.id) {
        setImageOnly(false);
        setTitle("");
        setBody("");
        clearImage();
        setRequestKey(crypto.randomUUID());
      }
      if (!result.id) setComposerOpen(true);
      else router.refresh();
    });
  }

  async function prepareReview(): Promise<void> {
    if (preparing || !audienceValid || !valid) return;
    setPreparing(true);
    try {
      const result = await previewLineAudienceAction(audience);
      if (!result.ok || result.count === 0) { setFeedback(result.message ?? "ไม่พบบัญชี LINE ผู้รับในกลุ่มที่เลือก"); return; }
      setAudiencePreview(result); setConfirmed(false); setSendError(""); setSendStatus(""); setComposerOpen(false); setReviewOpen(true);
    } catch { setFeedback("ตรวจผู้รับไม่สำเร็จ กรุณาลองอีกครั้ง"); }
    finally { setPreparing(false); }
  }

  function remove(): void {
    if (!deleting || pending) return;
    const id = deleting.id;
    startTransition(async () => {
      try {
        const result = await deleteLineAnnouncementAction(id);
        if (!result.ok) { setDeleteError(result.message); return; }
        setDeleting(null); setDeleteError(""); setFeedback(result.message);
        if (viewing?.id === id) setViewing(null);
        router.refresh();
      } catch { setDeleteError("เชื่อมต่อไม่สำเร็จ กรุณาลองใหม่"); }
    });
  }

  function retry(id: string): void {
    if (pending) return;
    startTransition(async () => {
      const result = await retryLineAnnouncementAction(id);
      setFeedback(result.message);
      router.refresh();
    });
  }

  const announcementStats = [
    { label: "ผู้รับที่เชื่อม LINE", value: recipientCount, unit: "บัญชีไม่ซ้ำ" },
    { label: "ประกาศล่าสุด", value: history.length, unit: "รายการ" },
    { label: "ส่งยังไม่ครบ", value: history.filter((item) => item.kind === "NEWS" && item.accepted < item.recipientCount).length, unit: "รายการ" },
  ];

  return <div className="space-y-5">
    <section aria-labelledby="announcement-workspace-title" className="overflow-hidden rounded-xl border border-line bg-card">
      <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-5">
        <div><h2 id="announcement-workspace-title" className="text-lg font-bold text-ink-strong">ศูนย์ประกาศโรงเรียน</h2><p className="mt-1 text-sm text-muted">ตรวจรายชื่อผู้รับและตัวอย่างข้อความก่อนยืนยันส่ง</p></div>
        <button type="button" onClick={() => setComposerOpen(true)} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-strong"><Megaphone className="size-4" aria-hidden="true" />เขียนประกาศใหม่</button>
      </div>
      <dl className="grid divide-y divide-line border-t border-line bg-surface/70 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {announcementStats.map(({ label, value, unit }) => (
          <div key={label} className="flex min-w-0 flex-wrap items-baseline justify-between gap-2 px-4 py-3 sm:flex-col sm:items-start sm:gap-1 sm:px-5">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="flex items-baseline gap-1.5"><span className="text-2xl font-bold text-ink-strong tabular-nums">{value.toLocaleString("th-TH")}</span><span className="text-xs text-muted">{unit}</span></dd>
          </div>
        ))}
      </dl>
    </section>
    <Dialog open={composerOpen} onOpenChange={setComposerOpen}><DialogContent className="sm:max-w-5xl"><DialogHeader className="text-left"><DialogTitle>สร้างประกาศ</DialogTitle><DialogDescription>เลือกผู้รับและรูปแบบประกาศ แล้วตรวจสอบก่อนส่ง</DialogDescription></DialogHeader>
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_260px]">
      <section className="rounded-2xl border border-line bg-card p-5 shadow-sm sm:p-6">
        <h2 className="text-lg font-bold text-ink-strong">เขียนประกาศ</h2>
        <p className="mt-1 text-sm text-muted">ตรวจเนื้อหาและจำนวนผู้รับก่อนส่งจริง</p>
        <AnnouncementAudiencePicker options={audienceOptions} value={audience} disabled={pending || preparing} onChange={(next) => { setAudience(next); setAudiencePreview(null); }} />
        {feedback && <p role="status" className="mt-3 text-sm text-brand-ink">{feedback}</p>}
        <fieldset className="mt-5">
          <legend className="text-sm font-semibold text-ink">รูปแบบประกาศ</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-line px-3 text-sm text-ink has-checked:border-brand has-checked:bg-brand-soft">
              <input type="radio" name="announcement-format" checked={!imageOnly} onChange={() => setImageOnly(false)} className="accent-brand" />
              ข้อความ (แนบรูปได้)
            </label>
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-line px-3 text-sm text-ink has-checked:border-brand has-checked:bg-brand-soft">
              <input type="radio" name="announcement-format" checked={imageOnly} onChange={() => setImageOnly(true)} className="accent-brand" />
              ส่งเฉพาะรูป
            </label>
          </div>
        </fieldset>
        <label className="mt-5 block text-sm font-semibold text-ink" htmlFor="line-announcement-title">{imageOnly ? "ชื่อในประวัติ (ไม่บังคับ)" : "หัวข้อ"}</label>
        <input id="line-announcement-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120}
          placeholder={imageOnly ? DEFAULT_IMAGE_ANNOUNCEMENT_TITLE : "เช่น แจ้งเปลี่ยนเวลาเลิกเรียน"} className="mt-1.5 w-full rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink outline-none focus:border-brand" />
        {!imageOnly && <>
        <div className="mt-5 flex items-end justify-between gap-3">
          <label className="text-sm font-semibold text-ink" htmlFor="line-announcement-body">รายละเอียด</label>
          <span className="text-xs tabular text-muted">{body.length}/3000</span>
        </div>
        <textarea id="line-announcement-body" value={body} onChange={(event) => setBody(event.target.value)} maxLength={3000} rows={7}
          placeholder="ระบุสิ่งที่เกิดขึ้น เวลา สถานที่ และสิ่งที่ผู้รับควรทำ" className="mt-1.5 w-full resize-y rounded-xl border border-line bg-surface px-4 py-3 text-sm leading-relaxed text-ink outline-none focus:border-brand" />
        </>}
        <section className="mt-4 rounded-xl border border-line bg-surface/50 p-4" aria-label="รูปภาพแนบประกาศ">
          <div className="flex flex-wrap items-center justify-between gap-2"><label htmlFor="line-announcement-image" className="inline-flex items-center gap-2 text-sm font-semibold text-ink"><ImagePlus className="size-4" aria-hidden="true" />{imageOnly ? "แนบรูปประกาศ (จำเป็น)" : "แนบรูปประกาศ (ไม่บังคับ)"}</label>{imageFile && <button type="button" disabled={pending} onClick={clearImage} className="inline-flex min-h-10 items-center gap-1 rounded-lg px-3 text-xs font-semibold text-danger"><X className="size-4" aria-hidden="true" />นำรูปออก</button>}</div>
          <input id="line-announcement-image" type="file" accept="image/jpeg,image/png,image/webp" onChange={chooseImage} disabled={pending || preparing} className="mt-2 block w-full min-w-0 text-sm text-muted file:mr-3 file:min-h-10 file:rounded-lg file:border-0 file:bg-brand-soft file:px-3 file:font-semibold file:text-brand-ink" />
          <p className="mt-2 text-xs leading-6 text-muted">JPG, PNG หรือ WebP ไม่เกิน 3 MB {imageOnly ? "· ผู้รับจะเห็นรูปอย่างเดียวใน LINE" : "· แนบได้ 1 รูป"}</p>
          {imageUrl && <div className="mt-3"><Image src={imageUrl} alt="ตัวอย่างรูปที่จะส่งพร้อมประกาศ" width={1200} height={800} unoptimized className="max-h-64 w-full rounded-lg bg-white object-contain" onError={() => setImageError("อ่านรูปไม่สำเร็จ กรุณาเลือกรูปใหม่")} /><p className="mt-2 break-all text-xs text-muted">{imageFile?.name}</p></div>}
          {imageError && <p role="alert" className="mt-2 text-sm text-danger">{imageError} <button type="button" onClick={clearImage} className="min-h-10 underline">ล้างรูปที่เลือก</button></p>}
        </section>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted">ส่งถึงบัญชี LINE ที่ผูกกับระบบเท่านั้น · นับบัญชีที่ซ้ำเพียงครั้งเดียว</p>
          <button type="button" disabled={!sendingEnabled || !configured || !audienceValid || !valid || pending || preparing} onClick={prepareReview}
            className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
            <Send className="size-4" /> {preparing ? "กำลังตรวจผู้รับ…" : imageOnly ? "ตรวจสอบผู้รับและรูป" : "ตรวจสอบผู้รับและข้อความ"}
          </button>
        </div>
      </section>
      <aside className="space-y-4">
        <div className="rounded-2xl border border-line bg-card p-5 shadow-sm">
          <p className="text-sm font-semibold text-muted">กลุ่มผู้รับที่เลือก</p><p className="mt-2 text-xl font-bold text-brand-ink">{audience.mode === "all" ? "ทั้งหมด" : audience.mode === "staff" ? "ครู/บุคลากร" : audience.mode === "classrooms" ? "ผู้ปกครองรายห้อง" : "รายบุคคล"}</p><p className="mt-2 text-xs leading-6 text-muted">ตรวจรายชื่อและจำนวนบัญชีที่ไม่นับซ้ำในขั้นถัดไป ไม่มีการส่งข้อความจนกดยืนยัน</p>
        </div>
        {!configured && <div className="rounded-2xl border border-warning bg-warning-soft p-4 text-sm text-ink">ยังไม่ได้ตั้งค่า LINE Channel access token บนเซิร์ฟเวอร์ จึงยังส่งประกาศไม่ได้</div>}
        <div className="rounded-2xl border border-line bg-card p-5 text-sm leading-relaxed text-muted shadow-sm">
          <p className="font-semibold text-ink">ก่อนส่ง</p>
          <p className="mt-2">ตรวจเนื้อหาก่อนส่ง การส่งประกาศนับรวมในโควตาของ LINE OA</p>
        </div>
      </aside>
    </div>

    </DialogContent></Dialog>

    {feedback && <div role="status" className="rounded-xl border border-line bg-brand-soft px-4 py-3 text-sm font-semibold text-ink">{feedback}</div>}

    {history.some((item) => item.kind === "NEWS" && (item.errorCode === "HTTP_401" || item.errorCode === "HTTP_403")) && <div className="rounded-xl border border-warning bg-warning-soft px-4 py-3 text-sm text-ink">
      LINE ปฏิเสธ Channel access token บนเซิร์ฟเวอร์ (401/403) กรุณาตรวจว่าเซิร์ฟเวอร์ใช้โทเคนแบบ Long-lived จาก OA ที่ถูกต้องและยังไม่ถูกเพิกถอน โทเคนชนิดนี้ไม่ต้องเปลี่ยนตามรอบปกติ อย่าออกโทเคนใหม่ถ้ายังไม่จำเป็น เพราะการออกใหม่อาจทำให้โทเคนเดิมใช้ไม่ได้ หากโทเคนถูกเพิกถอนหรือใช้ไม่ได้จริง ให้เปลี่ยนค่า <code>LINE_CHANNEL_ACCESS_TOKEN</code> ในการตั้งค่าเซิร์ฟเวอร์ แล้วเริ่มแอปใหม่ก่อนกด “ลองส่งต่อ” ไม่ต้องสร้างประกาศซ้ำ
    </div>}

    <section id="line-announcement-history" className="scroll-mt-20 overflow-hidden rounded-xl border border-line bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-4 sm:px-5"><h2 className="text-base font-bold text-ink-strong">รายการส่งล่าสุด</h2><div className="flex flex-wrap gap-2"><input aria-label="ค้นหาประกาศล่าสุด" value={historyQuery} onChange={(event) => setHistoryQuery(event.target.value)} placeholder="ค้นหาหัวข้อ" className="min-h-11 w-full min-w-0 rounded-xl sm:w-auto border border-line bg-surface px-3 text-sm" /><button type="button" aria-pressed={onlyIncomplete} onClick={() => setOnlyIncomplete(!onlyIncomplete)} className={`min-h-10 rounded-xl border px-3 text-xs font-semibold ${onlyIncomplete ? "border-brand bg-brand-soft text-brand-ink" : "border-line text-muted"}`}>ส่งยังไม่ครบ</button></div></div>
      {history.length === 0 ? <MascotEmptyState compact className="m-4" title="ยังไม่มีประกาศที่ส่งผ่าน LINE" description="เริ่มจากปุ่มเขียนประกาศใหม่ด้านบน" /> :
        <div className="divide-y divide-line md:max-h-[48dvh] md:overflow-y-auto">{visibleHistory.map((item) => {
          const remaining = item.recipientCount - item.accepted;
          return <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${item.kind === "EMERGENCY" ? "bg-danger-soft text-danger" : "bg-brand-soft text-brand-ink"}`}>{item.kind === "EMERGENCY" ? "เหตุฉุกเฉิน · เลิกใช้แล้ว" : "ข่าวสาร"}</span>
                {item.imageId && <span className="inline-flex items-center gap-1 text-xs text-muted"><ImagePlus className="size-3.5" aria-hidden="true" />{item.body ? "มีรูปแนบ" : "ส่งเฉพาะรูป"}</span>}
                <button type="button" onClick={() => setViewing(item)} className="min-h-10 text-left font-semibold text-brand-ink underline-offset-4 hover:underline">{item.title}</button>
              </div>
              <p className="mt-1 text-xs text-muted">{new Date(item.createdAt).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "medium", timeStyle: "short" })}{remaining > 0 ? ` · ${failureLabel(item.errorCode)}` : ""}</p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className={remaining === 0 ? "text-success" : "text-warning"}>{remaining === 0 ? <CheckCircle2 className="mr-1 inline size-4" /> : null}LINE รับแล้ว {item.accepted}/{item.recipientCount}</span>
              {remaining > 0 && item.kind === "NEWS" && (item.retryExpired
                ? <span className="text-xs font-medium text-muted">หมดเวลาส่งต่อ 24 ชั่วโมง</span>
                : <button type="button" disabled={pending || !sendingEnabled || !configured} onClick={() => retry(item.id)} className="rounded-lg border border-line px-3 py-1.5 font-semibold text-brand-ink disabled:opacity-50">{item.failed ? "ลองส่งต่อ" : "ส่งต่อ"}</button>)}
              <button type="button" disabled={pending} onClick={() => { setDeleteError(""); setDeleting(item); }} aria-label={`ลบประกาศ ${item.title}`} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line px-3 text-sm font-semibold text-danger hover:bg-danger-soft disabled:opacity-50"><Trash2 className="size-4" />ลบ</button>
            </div>
          </div>;
        })}</div>}
    </section>

    <ConfirmDialog open={deleting !== null} title="ลบประกาศ" message={`ต้องการลบ “${deleting?.title ?? ""}” ออกจากประวัติบนเว็บใช่ไหม? ข้อความที่ส่งถึง LINE แล้วจะยังอยู่ และคำขอส่งที่กำลังดำเนินการอาจส่งถึงผู้รับได้${deleteError ? `\n${deleteError}` : ""}`} confirmLabel="ยืนยันลบประกาศ" destructive pending={pending} onConfirm={remove} onClose={() => { setDeleting(null); setDeleteError(""); }} />
    {history.length > 0 && visibleHistory.length === 0 && <p className="py-4 text-center text-sm text-muted">ไม่พบประกาศที่ตรงกับตัวกรอง</p>}
    <Dialog open={viewing !== null} onOpenChange={(open) => { if (!open) setViewing(null); }}><DialogContent className="sm:max-w-xl"><DialogHeader className="text-left"><DialogTitle>{viewing?.title}</DialogTitle><DialogDescription>รายละเอียดข้อความที่ส่ง · LINE รับคำขอแล้ว {viewing?.accepted}/{viewing?.recipientCount} บัญชี</DialogDescription></DialogHeader>{viewing?.body && <p className="whitespace-pre-wrap break-words rounded-xl bg-blue-50 p-4 text-sm leading-7">{viewing.body}</p>}{viewing?.imageId && <a href={announcementImagePath(viewing.imageId)} target="_blank" rel="noreferrer" className="block"><Image src={announcementImagePath(viewing.imageId)} alt={`รูปแนบประกาศ ${viewing.title}`} width={1200} height={800} unoptimized className="max-h-80 w-full rounded-xl object-contain" /><span className="mt-1 block text-center text-xs text-brand-ink">เปิดรูปเต็มในแท็บใหม่</span></a>}<p className="text-xs leading-5 text-muted">การรับคำขอของ LINE ไม่ใช่สถานะว่าผู้รับอ่านข้อความแล้ว</p></DialogContent></Dialog>
    <Dialog open={reviewOpen} onOpenChange={(open) => { if (!pending) { setReviewOpen(open); if (!open) setComposerOpen(true); } }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>ตรวจประกาศก่อนส่ง</DialogTitle>
          <DialogDescription>LINE จะได้รับคำขอส่งข้อความนี้ถึง {selectedCount.toLocaleString("th-TH")} บัญชีที่ไม่ซ้ำ</DialogDescription>
        </DialogHeader>
        {imageOnly ? <p className="text-sm text-muted">ชื่อในประวัติ · {title.trim() || DEFAULT_IMAGE_ANNOUNCEMENT_TITLE}</p> : <div className="max-h-80 overflow-y-auto rounded-xl bg-surface p-3">
          <div className="overflow-hidden rounded-xl school-card">
            <div className="bg-brand px-4 py-3 text-sm font-bold text-white">ข่าวสารจากโรงเรียน</div>
            <div className="space-y-3 px-4 py-4"><p className="text-base font-bold text-ink-strong">{title.trim()}</p><div className="border-t border-line" /><p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">{body.trim()}</p></div>
            <p className="px-4 pb-3 text-right text-[11px] font-semibold tracking-wide text-muted">CHUMKOSOFT SCHOOL</p>
          </div>
        </div>}
        {imageUrl && <div className="rounded-xl border border-line bg-white p-2"><a href={imageUrl} target="_blank" rel="noreferrer"><Image src={imageUrl} alt="รูปแนบที่จะส่งเป็นข้อความรูปภาพใน LINE" width={1200} height={800} unoptimized className="max-h-64 w-full rounded-lg object-contain" /><span className="mt-2 block text-center text-xs text-brand-ink">เปิดรูปเต็มเพื่อตรวจสอบก่อนส่ง</span></a><p className="mt-1 text-center text-xs text-muted">{imageOnly ? "ผู้รับจะเห็นรูปนี้ใน LINE" : "รูปภาพแนบ · ส่งต่อจากการ์ดข้อความด้านบน"}</p></div>}
        <section className="rounded-xl border border-line p-3"><h3 className="text-sm font-semibold">ผู้รับจริง {selectedCount.toLocaleString("th-TH")} บัญชี</h3><p className="mt-1 text-xs text-muted">แสดงชื่อจากข้อมูลที่ผูกในระบบ บัญชีเดียวที่ผูกหลายรายการจะรวมไว้ในบรรทัดเดียว</p><ol className="mt-2 max-h-48 list-inside list-decimal space-y-2 overflow-y-auto text-xs leading-6">{audiencePreview?.labels.map((label, index) => <li key={index}>{label}</li>)}</ol></section>
        <label className="flex items-start gap-2 text-sm text-ink">
          <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} className="mt-1" />
          <span>{imageOnly ? "ฉันตรวจรูปและจำนวนผู้รับแล้ว" : "ฉันตรวจข้อความ รูปแนบ และจำนวนผู้รับแล้ว"}</span>
        </label>
        {sendError && <div className="space-y-2 rounded-lg bg-danger-soft p-3 text-sm text-danger">
          <p role="alert">{sendError}</p>
          <div className="flex flex-wrap gap-x-4">
            <button type="button" disabled={checkingStatus} className="min-h-11 font-semibold underline underline-offset-2" onClick={() => startStatusCheck(async () => {
              try {
                setSendStatus(await checkLineAnnouncementStatusAction(requestKey));
              } catch {
                setSendStatus("ตรวจสถานะไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองอีกครั้ง");
              }
            })}>{checkingStatus ? "กำลังตรวจสถานะ…" : "ตรวจสถานะประกาศฉบับนี้"}</button>
            <button type="button" className="min-h-11 font-semibold underline underline-offset-2" onClick={() => {
              setReviewOpen(false);
              router.refresh();
              document.getElementById("line-announcement-history")?.scrollIntoView({ block: "start" });
            }}>ดูรายการส่งล่าสุด</button>
          </div>
          <p role="status" className="text-ink">{sendStatus}</p>
        </div>}
        <DialogFooter>
          <button type="button" disabled={pending} onClick={() => { setReviewOpen(false); setComposerOpen(true); }} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-ink">กลับไปแก้ไข</button>
          <button type="button" disabled={!sendingEnabled || !confirmed || pending || checkingStatus} onClick={submit}
            className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            {pending ? "กำลังส่ง…" : `ยืนยันส่งถึง ${selectedCount.toLocaleString("th-TH")} บัญชี`}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>;
}
