ALTER TABLE "ScannerDevice" ADD COLUMN "admsAllowedIps" JSONB;

CREATE INDEX "ScannerSyncEvent_deviceId_createdAt_eventId_idx" ON "ScannerSyncEvent"("deviceId", "createdAt", "eventId");
