-- Face matching now runs on the ZKTeco devices. Keep consent and attendance separate.
CREATE OR REPLACE FUNCTION prevent_legacy_face_enrollment() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Legacy web face enrollment is disabled';
END;
$$;

CREATE OR REPLACE TRIGGER face_template_enrollment_disabled
BEFORE INSERT ON "FaceTemplate"
FOR EACH ROW EXECUTE FUNCTION prevent_legacy_face_enrollment();
