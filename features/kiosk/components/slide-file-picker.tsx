"use client";

import { useState } from "react";

export default function SlideFilePicker() {
  const [slots, setSlots] = useState([0]);
  return <fieldset className="grid gap-2 sm:col-span-2">
    <legend className="font-semibold">เพิ่มภาพพักจอ</legend>
    <p className="text-xs text-muted">เลือกพร้อมกันหรือเพิ่มทีละภาพได้ ภาพใหม่จะต่อท้ายชุดเดิม สูงสุด 8 ภาพต่อเครื่อง ไฟล์ที่เพิ่มต่อครั้งรวมไม่เกิน 3 MB</p>
    {slots.map((slot, index) => <input key={slot} type="file" multiple name="slides"
      aria-label={`เลือกภาพเพิ่มเติม ชุดที่ ${index + 1}`} accept="image/jpeg,image/png,image/webp"
      className="w-full rounded-lg border border-line bg-card p-2 text-sm"
      onChange={event => {
        if (event.currentTarget.files?.length && index === slots.length - 1 && slots.length < 8)
          setSlots(previous => [...previous, previous.length]);
      }} />)}
  </fieldset>;
}
