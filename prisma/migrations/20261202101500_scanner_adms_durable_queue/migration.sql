CREATE TABLE "ScannerAdmsQueueItem" (
    "id" UUID NOT NULL,
    "deviceId" UUID NOT NULL,
    "serial" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedAt" TIMESTAMP(3),
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "ScannerAdmsQueueItem_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ScannerAdmsQueueItem_deviceId_payloadHash_key" ON "ScannerAdmsQueueItem"("deviceId", "payloadHash");
CREATE INDEX "ScannerAdmsQueueItem_status_receivedAt_idx" ON "ScannerAdmsQueueItem"("status", "receivedAt");
CREATE INDEX "ScannerAdmsQueueItem_deviceId_status_idx" ON "ScannerAdmsQueueItem"("deviceId", "status");
ALTER TABLE "ScannerAdmsQueueItem" ADD CONSTRAINT "ScannerAdmsQueueItem_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "ScannerDevice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
