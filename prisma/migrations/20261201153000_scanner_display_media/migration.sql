CREATE TABLE "ScannerSlide" (
  "id" UUID PRIMARY KEY,
  "deviceId" UUID NOT NULL REFERENCES "ScannerDevice"("id") ON DELETE CASCADE,
  "position" INTEGER NOT NULL,
  "image" BYTEA NOT NULL
);
CREATE UNIQUE INDEX "ScannerSlide_deviceId_position_key" ON "ScannerSlide"("deviceId","position");
ALTER TABLE "ScannerDevice" ADD COLUMN "admsLastRows" JSONB, ADD COLUMN "admsUploadHistory" JSONB;

CREATE FUNCTION append_scanner_upload() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW."admsUploadHistory" := jsonb_build_array(jsonb_build_object(
    'at', NEW."admsLastUploadAt", 'result', NEW."admsLastUploadResult", 'rows', COALESCE(NEW."admsLastRows",'[]'::jsonb)
  )) || COALESCE((SELECT jsonb_agg(value ORDER BY ord) FROM jsonb_array_elements(OLD."admsUploadHistory") WITH ORDINALITY AS items(value,ord) WHERE ord < 20),'[]'::jsonb);
  RETURN NEW;
END;
$$;
CREATE TRIGGER scanner_upload_history BEFORE UPDATE OF "admsLastUploadAt" ON "ScannerDevice"
FOR EACH ROW WHEN (NEW."admsLastUploadAt" IS NOT NULL) EXECUTE FUNCTION append_scanner_upload();
