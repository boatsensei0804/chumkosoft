ALTER TYPE "BehaviorPointSource" ADD VALUE 'ABSENCE_ENTRY';

ALTER TABLE "DailyAttendance" ADD COLUMN "autoAbsence" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "BehaviorAbsenceRule" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "points" INTEGER NOT NULL DEFAULT 10,
    "cutoffTime" TEXT NOT NULL DEFAULT '15:00',
    "excludedDates" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "effectiveFrom" DATE NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BehaviorAbsenceRule_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BehaviorAbsenceRound" (
    "termId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "deductions" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "BehaviorAbsenceRound_pkey" PRIMARY KEY ("termId", "date")
);
