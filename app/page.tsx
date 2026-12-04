import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, ChevronDown, LogIn, LogOut, MessageCircle, ScanLine, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import BrandMark from "@/features/dashboard/components/brand-mark";
import HomeGuide from "@/features/guide/components/home-guide";
import HomeFeaturePreview from "./home-feature-preview";
import styles from "./home-hero.module.css";

export const metadata: Metadata = {
  title: "Chumkosoft — เชื่อมโรงเรียนกับครอบครัว",
  description: "เชื่อมการดูแลนักเรียนระหว่างโรงเรียน ครู และผู้ปกครอง ด้วยระบบเช็คชื่อ แจ้งเตือนผ่าน LINE และแจ้งลาในที่เดียว",
};

const exampleScans = [
  { name: "มะลิ ตัวอย่าง", classroom: "ม.1/1", action: "เข้าโรงเรียน", time: "07:42", icon: LogIn },
  { name: "ต้นกล้า ตัวอย่าง", classroom: "ม.1/2", action: "เข้าโรงเรียน", time: "07:48", icon: LogIn },
  { name: "มะลิ ตัวอย่าง", classroom: "ม.1/1", action: "ออกโรงเรียน", time: "16:35", icon: LogOut },
];

const steps = [
  { title: "รับรหัสจากโรงเรียน", text: "ขอรหัสเชื่อมบัญชีของบุตรหลานจากครูที่ปรึกษาหรือเจ้าหน้าที่" },
  { title: "เพิ่มเพื่อน LINE OA", text: "ใช้ QR หรือลิงก์ที่โรงเรียนให้ แล้วส่งรหัสเชื่อมบัญชีในแชท" },
  { title: "รับข่าวและส่งคำขอ", text: "เปิดเมนูใน LINE เพื่อรับข่าว แจ้งลา หรือขอมาสาย หากมีลูกหลายคน ให้ผูกบัญชีด้วยรหัสของแต่ละคน" },
];

const questions = [
  { title: "ผู้ปกครองต้องเข้าสู่ระบบเว็บไซต์ไหม?", answer: "รับข่าวและแจ้งลาผ่าน LINE OA หลังผูกบัญชีด้วยรหัสจากโรงเรียนได้เลย หากต้องเปิดเว็บไซต์ ให้ใช้บัญชีที่โรงเรียนจัดให้" },
  { title: "มีลูกมากกว่าหนึ่งคน ใช้ LINE เดียวได้ไหม?", answer: "ได้ค่ะ ส่งรหัสเชื่อมบัญชีของลูกแต่ละคนในแชท LINE OA เดียวกัน แล้วเลือกชื่อบุตรหลานเมื่อส่งคำขอ" },
  { title: "แจ้งลาแล้วจะทราบผลเมื่อไร?", answer: "คำขอจะส่งให้ครูที่ปรึกษาพิจารณา ผู้ปกครองตรวจผลได้ใน LINE โดยดูชื่อบุตรหลานและวันที่ของคำขอ" },
  { title: "ลืมบัญชีหรือผูก LINE ผิดคน ต้องทำอย่างไร?", answer: "ติดต่อครูที่ปรึกษาหรือผู้ดูแลระบบของโรงเรียนเพื่อตรวจสอบบัญชีและขอความช่วยเหลือ" },
];

const frame = "mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-12";
const navLink = "min-h-11 items-center rounded-lg px-2.5 text-sm font-medium text-ink hover:bg-surface-2 hover:text-brand-ink";

function SchoolPreview() {
  return (
    <figure className={`${styles.stage} relative isolate mx-auto w-full max-w-xl text-left`}>
      <section aria-labelledby="example-attendance-title" className={`${styles.dashboard} relative min-w-0 overflow-hidden rounded-2xl border border-line bg-card`}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-nav-surface px-3 py-3 text-nav-ink sm:px-4">
          <ScanLine aria-hidden="true" className="size-4 shrink-0 text-sky-accent" />
          <h2 id="example-attendance-title" className="min-w-0 flex-1 text-xs font-semibold sm:text-sm">บันทึกเข้า–ออกโรงเรียน</h2>
          <span className="text-[11px] text-nav-muted">ข้อมูลสมมติ</span>
        </div>
        <ul className="divide-y divide-line px-3 sm:px-4">
          {exampleScans.map(({ name, classroom, action, time, icon: Icon }) => (
            <li key={time} className="flex items-center gap-2 py-2.5 sm:gap-3 sm:py-3">
              <span className="hidden size-8 shrink-0 place-items-center rounded-lg bg-brand-softer text-brand-ink sm:grid"><Icon aria-hidden="true" className="size-4" /></span>
              <div className="min-w-0 flex-1">
                <p className="wrap-anywhere text-xs font-semibold text-ink-strong sm:text-sm">{name}</p>
                <p className="mt-0.5 text-[11px] text-muted sm:text-xs">{classroom} · {action}</p>
              </div>
              <time className="shrink-0 font-semibold tabular-nums text-brand-ink text-xs sm:text-sm" dateTime={time}>{time} น.</time>
            </li>
          ))}
        </ul>
        <div className="relative h-15 bg-brand-soft sm:h-25">
          <Image src="/mascot/campus-v2.webp" alt="" fill unoptimized sizes="(min-width: 1024px) 520px, 86vw" className="object-cover object-[right_48%]" />
        </div>
      </section>

      <section aria-labelledby="example-line-title" className={`${styles.phone} absolute z-10 rounded-[1.35rem] border-4 border-nav-surface bg-card p-2.5 sm:rounded-[1.6rem] sm:p-3.5`}>
        <div aria-hidden="true" className="mx-auto mb-3 h-1 w-8 rounded-full bg-line-strong sm:mb-4" />
        <div className="flex items-center gap-1.5 sm:gap-2">
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-success-soft text-success sm:size-9"><MessageCircle aria-hidden="true" className="size-4" /></span>
          <h2 id="example-line-title" className="text-xs font-bold text-ink-strong sm:text-sm">แจ้งเตือน LINE</h2>
        </div>
        <div className="mt-3 rounded-lg bg-success-soft p-2 text-xs sm:p-3 sm:text-sm">
          <p className="font-semibold text-success">เข้าโรงเรียนแล้ว</p>
          <p className="mt-0.5 text-ink-strong">มะลิ ตัวอย่าง</p>
          <time className="mt-1 block text-[11px] tabular-nums text-muted" dateTime="07:42">07:42 น.</time>
        </div>
        <div className="mt-2 rounded-lg bg-surface p-2 text-[11px] text-muted sm:px-3 sm:py-2.5 sm:text-xs">ติดตามข่าวและคำขอลาผ่าน LINE</div>
      </section>

      <Image src="/mascot/dashboard/welcome.webp" alt="" width={256} height={256} loading="eager"
        sizes="(min-width: 1024px) 144px, 112px" className={`${styles.mascot} pointer-events-none absolute z-20 h-auto object-contain`} />
    </figure>
  );
}

export default function Home(): React.ReactNode {
  return (
    <div className="min-h-dvh bg-card text-ink">
      <a href="#main-content" className="sr-only z-50 rounded-lg bg-card p-3 focus:not-sr-only focus:fixed focus:start-4 focus:top-4">ข้ามไปเนื้อหาหลัก</a>
      <header className="border-b border-line bg-card">
        <div className={`${frame} grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 py-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]`}>
          <Link href="/" aria-label="Chumkosoft หน้าแรก" className="w-fit rounded-lg"><BrandMark /></Link>
          <nav aria-label="เมนูหลัก" className="col-span-2 row-start-2 flex flex-wrap gap-x-1 border-t border-line pt-1 md:col-span-1 md:row-start-1 md:col-start-2 md:justify-center md:gap-x-2 md:border-0 md:pt-0">
            <a href="#features" className={`inline-flex ${navLink}`}>ฟังก์ชันโรงเรียน</a>
            <a href="#families" className={`inline-flex ${navLink}`}>ผู้ปกครอง</a>
            <a href="#manual" className={`inline-flex ${navLink}`}>คู่มือใช้งาน</a>
          </nav>
          <Button asChild className="col-start-2 row-start-1 min-h-11 justify-self-end md:col-start-3">
            <Link href="/login">เข้าสู่ระบบ <ArrowRight aria-hidden="true" className="hidden sm:block" /></Link>
          </Button>
        </div>
      </header>

      <main id="main-content">
        <section aria-labelledby="home-title" className={`${styles.hero} border-b border-line`}>
          <div className={`${frame} grid min-w-0 items-center gap-y-10 py-10 sm:py-14 lg:grid-cols-[minmax(0,0.91fr)_minmax(0,1.09fr)] lg:gap-x-10 lg:py-20`}>
            <div className="min-w-0">
              <h1 id="home-title" className="text-balance text-[clamp(2.05rem,4vw,3.75rem)] font-bold leading-[1.16] tracking-tight text-ink-strong">
                เช็กชื่อและดูแลนักเรียน <span className="block text-brand-ink">จากโรงเรียนถึงบ้าน</span>
              </h1>
              <p className="mt-4 max-w-[40ch] text-pretty text-base leading-relaxed text-muted sm:mt-6 sm:text-lg">
                บันทึกเวลาเข้า–ออก เช็กชื่อรายคาบ และให้ผู้ปกครองรับข่าว แจ้งลา หรือขอมาสายผ่าน LINE ของโรงเรียน
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-2 sm:mt-8 sm:gap-3">
                <Button asChild size="lg" className="group min-h-12 rounded-xl">
                  <Link href="/login">เข้าสู่ระบบโรงเรียน <ArrowRight aria-hidden="true" className="motion-safe:transition-transform motion-safe:duration-150 motion-safe:group-hover:translate-x-1" /></Link>
                </Button>
                <Button asChild variant="outline" size="lg" className="min-h-12 rounded-xl"><a href="#features">ดูตัวอย่างการใช้งาน</a></Button>
              </div>
            </div>
            <SchoolPreview />
          </div>
        </section>

        <section id="features" aria-labelledby="features-title" className="scroll-mt-6 bg-surface">
          <div className={`${frame} py-10 sm:py-14`}>
            <h2 id="features-title" className="mb-5 max-w-[34ch] text-2xl font-bold leading-tight text-ink-strong sm:mb-7 sm:text-3xl">งานประจำวันของโรงเรียนในระบบเดียว</h2>
            <HomeFeaturePreview />
          </div>
        </section>

        <section id="families" aria-labelledby="families-title" className={`${frame} scroll-mt-6 py-12 sm:py-16`}>
          <div className="grid gap-7 rounded-2xl bg-ink-strong p-6 text-white sm:p-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-14 lg:p-10">
            <div>
              <h2 id="families-title" className="max-w-[16ch] text-2xl font-bold leading-tight sm:text-3xl">เชื่อม LINE ของผู้ปกครอง</h2>
              <p className="mt-3 max-w-[38ch] text-sm leading-7 text-white/85">ใช้บัญชี LINE เดียวรับข่าวจากโรงเรียนและติดตามคำขอของบุตรหลานได้</p>
              <Link href="/guide?role=parent" className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-semibold text-sky-accent underline underline-offset-4 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-accent">
                คู่มือผู้ปกครอง <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            </div>
            <ol className="divide-y divide-white/20 border-t border-white/20 lg:border-t-0">
              {steps.map((step, index) => (
                <li key={step.title} className="flex gap-4 py-4 last:pb-0 lg:first:pt-0">
                  <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-sky-accent font-semibold text-ink-strong">{index + 1}</span>
                  <div>
                    <h3 className="font-semibold">{step.title}</h3>
                    <p className="mt-1 text-sm leading-7 text-white/85">{step.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <div className="border-y border-line bg-card pb-10 sm:pb-14">
          <HomeGuide />
          <div className="mx-auto max-w-6xl px-5 pt-5 sm:px-8">
            <Link href="/guide?role=teacher" className="inline-flex min-h-11 items-center gap-2 rounded-md font-semibold text-brand-ink underline-offset-4 hover:underline">
              เปิดคู่มือครู <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        </div>

        <section aria-labelledby="faq-title" className={`${frame} grid gap-7 py-12 sm:py-16 lg:grid-cols-[minmax(0,0.65fr)_minmax(0,1fr)] lg:gap-12`}>
          <h2 id="faq-title" className="text-2xl font-bold text-ink-strong sm:text-3xl">คำถามที่พบบ่อย</h2>
          <div className="divide-y divide-line border-y border-line">
            {questions.map(({ title, answer }) => (
              <details key={title} className="group">
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded-md py-4 text-sm font-semibold text-ink-strong hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand [&::-webkit-details-marker]:hidden">
                  {title}
                  <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-brand motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out group-open:rotate-180" />
                </summary>
                <p className="max-w-[60ch] pb-4 pe-6 text-sm leading-7 text-muted">{answer}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-card">
        <div className={`${frame} flex flex-col justify-between gap-4 py-6 text-sm text-muted sm:flex-row sm:items-center`}>
          <Link href="/" aria-label="Chumkosoft หน้าแรก" className="w-fit rounded-lg"><BrandMark /></Link>
          <p className="flex max-w-[44ch] items-start gap-2 leading-relaxed">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand" />
            ข้อมูลนักเรียนเปิดดูได้เฉพาะบัญชีที่ได้รับสิทธิ์จากโรงเรียน
          </p>
        </div>
      </footer>
    </div>
  );
}
