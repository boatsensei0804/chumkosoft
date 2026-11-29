"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export default function AttendanceRosterDialog({ title, description, overviewHref, returnFocusId, children }: {
  title: string;
  description: string;
  overviewHref: string;
  returnFocusId: string;
  children: ReactNode;
}): ReactNode {
  const router = useRouter();
  const [open, setOpen] = useState(true);

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => {
      if (nextOpen) return;
      setOpen(false);
      router.replace(overviewHref, { scroll: false });
    }}>
      <DialogContent className="min-w-0 sm:max-w-5xl" onCloseAutoFocus={(event) => {
        event.preventDefault();
        const target = document.getElementById(returnFocusId) ?? document.getElementById("attendance-rooms-title");
        target?.focus({ preventScroll: true });
      }}>
        <DialogHeader>
          <DialogTitle className="leading-snug">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}
