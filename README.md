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
