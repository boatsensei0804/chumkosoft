This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
# chumkosoft

## เช็กชื่อใน LINE (LIFF)

1. ใน LINE Developers Console เพิ่ม LIFF ใน LINE Login channel ที่อยู่ใต้ Provider เดียวกับ Messaging API ของโรงเรียน
2. ตั้ง Endpoint URL เป็น `https://chumkosoft.com/line/attendance` หรือเส้นทางเดียวกันบนโดเมนที่ใช้งานจริง เลือกขนาด **Full** และ scope `openid`
3. ตั้ง `LINE_ATTENDANCE_LIFF_ID` เป็น LIFF ID และ `LINE_LOGIN_CHANNEL_ID` เป็น Channel ID ของ LINE Login ใน environment ของเซิร์ฟเวอร์ แล้วโหลดบริการแอปใหม่

เมื่อกำหนดค่าครบ เมนูบันทึกเช็กชื่อจะเปิดตารางใน LINE ครูต้องผูกบัญชี LINE กับบัญชีครูหนึ่งบัญชี และจะเห็นเฉพาะห้องที่รับผิดชอบ หากยังไม่มีค่าทั้งสอง ระบบจะแสดงขั้นตอนเช็กชื่อผ่านแชตเดิม

## ย้ายรูปประกาศ LINE ไป PostgreSQL

Docker Compose ชุดปัจจุบันใช้ PostgreSQL เก็บรูปเต็มและรูปย่อ พร้อมใช้ URL รูปเดิมใน LINE การติดตั้งใหม่ใช้ `docker-compose.yml` กับ `docker-compose.prod.yml` ได้เลย

ก่อนอัปเกรด ให้อัปเดตสคริปต์ deploy บนเครื่องเดิมให้ตรงกับ `scripts/deploy-production.sh` รุ่นนี้ ซึ่งรันการย้ายรูปก่อนสลับเว็บ ไฟล์ `docker-compose.rustfs.yml` เป็น overlay ว่างสำหรับสคริปต์รุ่นเดิมที่ยังอ้างชื่อไฟล์นั้นค่ะ

- **อัปเกรดบนเครื่องเดิม** ให้ที่เก็บไฟล์เดิมยังทำงานระหว่างขั้น `migrate` และเก็บค่า `MINIO_*` เดิมใน `.env` ไว้จนตรวจว่ารูปเก่าเปิดได้ ขั้นนี้จะคัดลอกรูปก่อนอัปเดตเว็บ และรันซ้ำเพื่อต่อจากที่ค้างได้
- **กู้คืนบนเครื่องใหม่** ถ้าฐานข้อมูลที่กู้ยังมีรูปอยู่ในที่เก็บเดิม ให้ส่งออกไฟล์ตาม key เดิมใต้ `announcements/<image-id>/` แล้วรันขั้น `migrate` โดยเมานต์โฟลเดอร์ที่ส่งออกแบบอ่านอย่างเดียวและตั้ง `LEGACY_ANNOUNCEMENT_IMAGE_DIR` ให้ชี้ไปที่ตำแหน่งเมานต์

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml run --rm --build \
  -v "/path/to/export:/legacy-images:ro" \
  -e LEGACY_ANNOUNCEMENT_IMAGE_DIR=/legacy-images migrate
```

เปิดรูปเต็มและรูปย่อจากลิงก์ประกาศเดิมก่อนปิดที่เก็บไฟล์เดิม ตัวนำเข้าย้ายเฉพาะรูปประกาศและจะหยุดถ้ารูปที่อ้างถึงขาดหรือเสียหาย เครื่องมือจัดการรูปใบหน้าจากระบบเก่ายังใช้ที่เก็บเดิมเมื่อจำเป็นต้องจัดการข้อมูลชุดนั้น
