ALTER TABLE "ScannerDevice" ADD COLUMN "verificationUserIds" JSONB;
ALTER TABLE "ScannerDevice" ADD COLUMN "verificationInventoryAt" TIMESTAMP(3);

CREATE TABLE "ScannerVerificationSession" (
    "id" TEXT NOT NULL,
    "deviceId" UUID NOT NULL,
    "expectedStudentId" TEXT NOT NULL,
    "expectedCode" TEXT NOT NULL,
    "expectedName" TEXT NOT NULL,
    "startedById" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScannerVerificationSession_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ScannerVerificationObservation" (
    "sessionId" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "capturedAt" TIMESTAMP(3) NOT NULL,
    "userId" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "matchedCode" TEXT,

    CONSTRAINT "ScannerVerificationObservation_pkey" PRIMARY KEY ("sessionId", "eventKey")
);

CREATE INDEX "ScannerVerificationSession_deviceId_startedAt_endsAt_idx" ON "ScannerVerificationSession"("deviceId", "startedAt", "endsAt");
CREATE INDEX "ScannerVerificationObservation_eventKey_idx" ON "ScannerVerificationObservation"("eventKey");
ALTER TABLE "ScannerVerificationSession" ADD CONSTRAINT "ScannerVerificationSession_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "ScannerDevice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ScannerVerificationObservation" ADD CONSTRAINT "ScannerVerificationObservation_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ScannerVerificationSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
