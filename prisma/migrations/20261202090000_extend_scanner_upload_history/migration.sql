CREATE OR REPLACE FUNCTION append_scanner_upload() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW."admsUploadHistory" := jsonb_build_array(jsonb_build_object(
    'at', NEW."admsLastUploadAt", 'result', NEW."admsLastUploadResult", 'rows', COALESCE(NEW."admsLastRows",'[]'::jsonb)
  )) || COALESCE((SELECT jsonb_agg(value ORDER BY ord) FROM jsonb_array_elements(OLD."admsUploadHistory") WITH ORDINALITY AS items(value,ord) WHERE ord < 100),'[]'::jsonb);
  RETURN NEW;
END;
$$;
