import { ArrowRight, ClipboardCheck, MessageCircle, ScanLine } from "lucide-react";
import Link from "next/link";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const modules = [
  {
    id: "attendance",
    label: "เข้า–ออกโรงเรียน",
    icon: ScanLine,
    title: "เห็นเวลาสแกนของนักเรียน",
    description: "ดูเวลาเข้า–ออกจากเครื่องสแกน และเปิดตรวจบันทึกย้อนหลังแยกตามห้องได้",
    rows: [
      { title: "มะลิ ตัวอย่าง", detail: "เข้าโรงเรียน", status: "07:42 น." },
      { title: "ต้นกล้า ตัวอย่าง", detail: "เข้าโรงเรียน", status: "07:48 น." },
      { title: "มะลิ ตัวอย่าง", detail: "ออกจากโรงเรียน", status: "16:35 น." },
    ],
    href: "/login",
    action: "เข้าสู่ระบบโรงเรียน",
  },
  {
    id: "line",
    label: "แจ้งเตือน LINE",
    icon: MessageCircle,
    title: "ให้ผู้ปกครองติดตามข่าวผ่าน LINE",
    description: "เมื่อผูกบัญชีแล้ว ผู้ปกครองรับประกาศโรงเรียนและการแจ้งเตือนการมาเรียนของบุตรหลานผ่าน LINE OA ได้",
    rows: [
      { title: "บันทึกเข้าโรงเรียนแล้ว", detail: "มะลิ ตัวอย่าง · 07:42 น.", status: "เข้าโรงเรียน" },
      { title: "ประกาศจากโรงเรียน", detail: "กิจกรรมวันศุกร์สำหรับผู้ปกครอง", status: "ประกาศ" },
    ],
    href: "/guide?role=parent",
    action: "ดูวิธีเชื่อม LINE",
  },
  {
    id: "leave",
    label: "แจ้งลา–มาสาย",
    icon: ClipboardCheck,
    title: "ส่งคำขอและติดตามผลได้ในที่เดียว",
    description: "ผู้ปกครองส่งคำขอผ่าน LINE ครูที่ปรึกษาเปิดพิจารณาจากเว็บ แล้วผู้ปกครองติดตามผลได้ในแชท",
    rows: [
      { title: "แจ้งลาป่วย", detail: "มะลิ ตัวอย่าง · วันที่ 4 ธันวาคม", status: "อนุมัติแล้ว" },
      { title: "ขอมาสาย", detail: "ต้นกล้า ตัวอย่าง · คาดว่าถึง 08:30 น.", status: "รอพิจารณา" },
    ],
    href: "/guide?role=parent",
    action: "ดูวิธีส่งคำขอ",
  },
];

export default function HomeFeaturePreview() {
  return (
    <Tabs defaultValue="attendance" className="gap-4">
      <TabsList aria-label="ตัวอย่างฟังก์ชันของโรงเรียน" className="grid w-full grid-cols-3 items-stretch gap-1 rounded-xl border border-line bg-card p-1.5 group-data-[orientation=horizontal]/tabs:h-auto sm:w-fit sm:gap-2">
        {modules.map(({ id, label, icon: Icon }) => (
          <TabsTrigger key={id} value={id} className="h-auto min-h-11 min-w-0 gap-1.5 px-1.5 text-center text-xs whitespace-normal text-muted data-[state=active]:bg-brand-soft data-[state=active]:text-brand-ink sm:px-4 sm:text-sm">
            <Icon aria-hidden="true" className="hidden size-4 sm:block" /> {label}
          </TabsTrigger>
        ))}
      </TabsList>
      {modules.map(({ id, label, icon: Icon, title, description, rows, href, action }) => (
        <TabsContent key={id} value={id} className="grid min-w-0 gap-6 rounded-2xl border border-line bg-card p-4 focus-visible:outline-2 focus-visible:outline-brand sm:p-7 lg:grid-cols-[0.85fr_1.15fr] lg:items-center lg:gap-10">
          <div className="min-w-0">
            <h3 className="text-xl font-bold text-ink-strong sm:text-2xl">{title}</h3>
            <p className="mt-2 max-w-[42ch] text-sm leading-7 text-muted sm:text-base">{description}</p>
            <Link href={href} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-md font-semibold text-brand-ink underline-offset-4 hover:underline">
              {action} <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
          <div className="min-w-0 overflow-hidden rounded-xl border border-line bg-surface">
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-3 sm:px-4">
              <Icon aria-hidden="true" className="size-4 text-brand" />
              <span className="flex-1 text-sm font-semibold text-ink-strong">{label}</span>
              <span className="text-xs text-muted">ข้อมูลสมมติ</span>
            </div>
            <ul className="divide-y divide-line bg-card">
              {rows.map((row) => <li key={row.title + row.detail} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-3 sm:px-4">
                <div className="min-w-0">
                  <p className="wrap-anywhere text-sm font-semibold text-ink-strong">{row.title}</p>
                  <p className="mt-0.5 text-xs text-muted">{row.detail}</p>
                </div>
                <span className="rounded-md bg-brand-softer px-2 py-1 text-xs font-semibold tabular-nums text-brand-ink">{row.status}</span>
              </li>)}
            </ul>
          </div>
        </TabsContent>
      ))}
    </Tabs>
  );
}
