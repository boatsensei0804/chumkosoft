ALTER TABLE "LeaveRequest"
  ALTER COLUMN "parentLineUserId" DROP NOT NULL,
  ADD COLUMN "submittedByUserId" TEXT;

ALTER TABLE "LeaveRequest"
  ADD CONSTRAINT "LeaveRequest_submittedByUserId_fkey"
  FOREIGN KEY ("submittedByUserId") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
