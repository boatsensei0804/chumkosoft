CREATE TABLE "StudentAppointment" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "walkIn" BOOLEAN NOT NULL,
    "termId" TEXT NOT NULL,
    "createdById" TEXT,
    CONSTRAINT "StudentAppointment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StudentAppointmentParticipant" (
    "appointmentId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    CONSTRAINT "StudentAppointmentParticipant_pkey" PRIMARY KEY ("appointmentId", "studentId")
);

CREATE INDEX "StudentAppointment_date_createdById_idx" ON "StudentAppointment"("date", "createdById");
CREATE INDEX "StudentAppointment_termId_idx" ON "StudentAppointment"("termId");
CREATE INDEX "StudentAppointmentParticipant_studentId_idx" ON "StudentAppointmentParticipant"("studentId");
CREATE INDEX "ScannerSyncEvent_studentId_capturedAt_idx" ON "ScannerSyncEvent"("studentId", "capturedAt");

ALTER TABLE "StudentAppointment" ADD CONSTRAINT "StudentAppointment_termId_fkey" FOREIGN KEY ("termId") REFERENCES "Term"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudentAppointment" ADD CONSTRAINT "StudentAppointment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "StudentAppointmentParticipant" ADD CONSTRAINT "StudentAppointmentParticipant_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "StudentAppointment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudentAppointmentParticipant" ADD CONSTRAINT "StudentAppointmentParticipant_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
