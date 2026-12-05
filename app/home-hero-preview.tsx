import Image from "next/image";
import { ArrowDownLeft, ArrowUpRight, Check, CheckCircle2, Clock3, Fingerprint, MessageCircle, ScanFace, ScanLine } from "lucide-react";
import { HomeMotionToggle } from "./home-motion";
import styles from "./home-hero.module.css";

const updates = [
  { title: "นักเรียนเดินทางถึงโรงเรียนแล้ว", detail: "มะลิ ตัวอย่าง · 07:42 น.", icon: ArrowDownLeft },
  { title: "สแกนเข้าเรียนสำเร็จ", detail: "ระบบบันทึกเวลา 07:42 น.", icon: ScanLine },
  { title: "นักเรียนเดินทางกลับบ้านแล้ว", detail: "มะลิ ตัวอย่าง · 16:35 น.", icon: ArrowUpRight },
  { title: "แจ้งเตือนผู้ปกครองผ่าน LINE สำเร็จ", detail: "ตัวอย่างการแจ้งเตือนเวลาออก", icon: CheckCircle2 },
];
const stats = [
  { label: "เข้าแล้ว", value: 28, className: styles.arrived },
  { label: "มาสาย", value: 2, className: styles.late },
  { label: "รอบันทึก", value: 1, className: styles.waiting },
];

function AttendanceDashboard() {
  return (
    <section aria-labelledby="example-attendance-title" className={styles.dashboardCard}>
      <div className={styles.mockBar}>
        <ScanLine aria-hidden="true" className="size-4 shrink-0 text-sky-accent" />
        <h2 id="example-attendance-title" className="text-sm font-semibold">จอสแกนเข้า–ออกโรงเรียน</h2>
      </div>
      <div className="p-3 sm:p-4">
        <dl className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
          {stats.map(({ label, value, className }) => (
            <div key={label} className={`${className} min-w-0 rounded-lg px-1.5 py-2 sm:px-2.5`}>
              <dt className="text-xs font-medium">{label}</dt>
              <dd className="text-lg font-bold leading-tight tabular-nums sm:text-2xl">
                <span className="sr-only">{value}</span><span className={styles.statNumber} aria-hidden="true">{value}</span>
                <span className={styles.statCounter} aria-hidden="true" />
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-3 flex min-w-0 items-center gap-2 border-t border-line pt-2">
          <CheckCircle2 aria-hidden="true" className="size-4 shrink-0 text-success" />
          <div className="min-w-0">
            <p className="text-xs text-muted">บันทึกเข้าโรงเรียนแล้ว</p>
            <p className="wrap-anywhere text-sm font-bold text-ink-strong">มะลิ ตัวอย่าง</p>
          </div>
          <time dateTime="07:42" className="ms-auto shrink-0 text-xs font-semibold tabular-nums text-ink">07:42 น.</time>
        </div>
      </div>
    </section>
  );
}

function LinePhone() {
  return (
    <section aria-labelledby="example-line-title" className={styles.phoneCard}>
      <div className="flex items-center gap-1.5 border-b border-line p-2.5 sm:gap-2 sm:p-3">
        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-success-soft text-success"><MessageCircle aria-hidden="true" className="size-4" /></span>
        <h2 id="example-line-title" className="text-xs font-bold text-ink-strong sm:text-sm">LINE ผู้ปกครอง</h2>
      </div>
      <ul className={styles.updates}>
        {updates.map(({ title, detail, icon: Icon }) => (
          <li key={title} className={styles.update}>
            <Icon className="size-4 shrink-0 text-success" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs font-bold leading-snug text-ink-strong">{title}</p>
              <p className="mt-1 text-xs leading-tight text-muted">{detail}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function AttendanceDevices() {
  return (
    <div className={styles.deviceTray} role="group" aria-label="ตัวอย่างเครื่องสแกนใบหน้าและลายนิ้วมือ">
      <div className={styles.faceDevice}>
        <div className={styles.faceScreen}>
          <ScanFace aria-hidden="true" className="size-7" />
          <span className={styles.scanBeam} aria-hidden="true" />
          <span className={styles.scanSuccess} aria-hidden="true"><Check className="size-4" /></span>
        </div>
        <span>สแกนใบหน้า</span>
      </div>
      <div className={styles.fingerprintDevice}>
        <span className={styles.fingerprintPad}><Fingerprint aria-hidden="true" className="size-6" /><Check className={styles.fingerprintCheck} aria-hidden="true" /></span>
        <span>ลายนิ้วมือ</span>
      </div>
      <p className={styles.deviceStatus}><span aria-hidden="true" />สแกนสำเร็จ</p>
    </div>
  );
}

export default function HomeHeroPreview() {
  return (
    <figure className={styles.preview}>
      <figcaption className="flex min-h-11 flex-wrap items-center justify-between gap-x-2 text-xs font-semibold text-muted sm:text-sm">
        ตัวอย่างหน้าจอ · ข้อมูลสมมติ <HomeMotionToggle />
      </figcaption>
      <div className={styles.stage} data-home-stage="demo">
        <div className={styles.depthPlane}>
          <div className={styles.orbit} aria-hidden="true" data-depth=".15" />
          <div className={styles.dashboard} data-depth=".38">
            <div className={styles.enter} data-enter="dashboard"><AttendanceDashboard /></div>
          </div>
          <div className={styles.phone} data-depth=".82">
            <div className={styles.enter} data-enter="phone"><LinePhone /></div>
          </div>
          <div className={styles.mascot} data-depth="1.15">
            <div className={styles.enter} data-enter="mascot">
              <Image src="/mascot/dashboard/welcome.webp" alt="" width={360} height={360}
                sizes="(min-width: 1024px) 120px, 96px" className={styles.mascotIdle} />
            </div>
          </div>
          <div className={styles.devices} data-depth="1.05">
            <div className={styles.enter} data-enter="devices"><AttendanceDevices /></div>
          </div>
          <div className={styles.signal} data-depth=".65" aria-hidden="true">
            <span className={styles.signalIcon} data-enter="signal"><Clock3 className="size-5" /></span>
          </div>
        </div>
      </div>
    </figure>
  );
}
