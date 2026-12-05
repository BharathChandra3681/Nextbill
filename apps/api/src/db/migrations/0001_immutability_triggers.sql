-- Issued documents are immutable (docs/SPEC.md → Business rules → Document lifecycle).
-- Once status <> 'draft', only these columns may change:
--   payment_status, pdf_path, pdf_sha256, updated_at,
--   status (issued → cancelled only), cancelled_at, cancel_reason,
--   advance_applied_minor and written_off_minor (settlement bookkeeping, not invoice values).
CREATE OR REPLACE FUNCTION documents_enforce_immutability() RETURNS trigger AS $$
DECLARE
  mutable text[] := ARRAY['payment_status','pdf_path','pdf_sha256','updated_at','status',
                          'cancelled_at','cancel_reason','advance_applied_minor','written_off_minor'];
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'Document % is % and cannot be deleted', OLD.number, OLD.status
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status = 'draft' THEN
    RETURN NEW;
  END IF;

  IF (to_jsonb(NEW) - mutable) IS DISTINCT FROM (to_jsonb(OLD) - mutable) THEN
    RAISE EXCEPTION 'Document % is % and its financial fields cannot be changed', OLD.number, OLD.status
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.status <> OLD.status THEN
    IF NOT (OLD.status = 'issued' AND NEW.status = 'cancelled') THEN
      RAISE EXCEPTION 'Invalid status change % → % for document %', OLD.status, NEW.status, OLD.number
        USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.cancel_reason IS NULL OR btrim(NEW.cancel_reason) = '' THEN
      RAISE EXCEPTION 'A cancel reason is required' USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (SELECT 1 FROM payment_allocations a WHERE a.document_id = OLD.id) THEN
      RAISE EXCEPTION 'Document % has payments allocated and cannot be cancelled', OLD.number
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF OLD.status = 'cancelled' AND (
       NEW.cancelled_at IS DISTINCT FROM OLD.cancelled_at OR
       NEW.cancel_reason IS DISTINCT FROM OLD.cancel_reason OR
       NEW.advance_applied_minor IS DISTINCT FROM OLD.advance_applied_minor OR
       NEW.written_off_minor IS DISTINCT FROM OLD.written_off_minor) THEN
    RAISE EXCEPTION 'Cancelled document % cannot be changed', OLD.number USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER documents_immutability
  BEFORE UPDATE OR DELETE ON documents
  FOR EACH ROW EXECUTE FUNCTION documents_enforce_immutability();
--> statement-breakpoint
-- Lines of a non-draft document can't be inserted, changed or deleted.
CREATE OR REPLACE FUNCTION document_lines_enforce_immutability() RETURNS trigger AS $$
DECLARE
  doc_id uuid;
  doc_status text;
BEGIN
  doc_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.document_id ELSE NEW.document_id END;
  SELECT status INTO doc_status FROM documents WHERE id = doc_id;
  IF doc_status IS NOT NULL AND doc_status <> 'draft' THEN
    RAISE EXCEPTION 'Lines of an issued document cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.document_id <> NEW.document_id THEN
    SELECT status INTO doc_status FROM documents WHERE id = OLD.document_id;
    IF doc_status IS NOT NULL AND doc_status <> 'draft' THEN
      RAISE EXCEPTION 'Lines of an issued document cannot be changed' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER document_lines_immutability
  BEFORE INSERT OR UPDATE OR DELETE ON document_lines
  FOR EACH ROW EXECUTE FUNCTION document_lines_enforce_immutability();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION timesheet_entries_enforce_immutability() RETURNS trigger AS $$
DECLARE
  line_id uuid;
  doc_status text;
BEGIN
  line_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.document_line_id ELSE NEW.document_line_id END;
  SELECT d.status INTO doc_status
    FROM document_lines l JOIN documents d ON d.id = l.document_id
   WHERE l.id = line_id;
  IF doc_status IS NOT NULL AND doc_status <> 'draft' THEN
    RAISE EXCEPTION 'Timesheet of an issued document cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER timesheet_entries_immutability
  BEFORE INSERT OR UPDATE OR DELETE ON timesheet_entries
  FOR EACH ROW EXECUTE FUNCTION timesheet_entries_enforce_immutability();
--> statement-breakpoint
-- The activity log is append-only.
CREATE OR REPLACE FUNCTION activity_log_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'activity_log is append-only' USING ERRCODE = 'check_violation';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER activity_log_no_update
  BEFORE UPDATE OR DELETE ON activity_log
  FOR EACH ROW EXECUTE FUNCTION activity_log_append_only();
--> statement-breakpoint
-- Only one company_settings / email_settings / reminder_settings row may exist.
CREATE UNIQUE INDEX company_settings_singleton ON company_settings ((true));
--> statement-breakpoint
CREATE UNIQUE INDEX email_settings_singleton ON email_settings ((true));
--> statement-breakpoint
CREATE UNIQUE INDEX reminder_settings_singleton ON reminder_settings ((true));
--> statement-breakpoint
-- One default bank account per currency.
CREATE UNIQUE INDEX bank_accounts_default_per_currency ON bank_accounts (currency) WHERE is_default_for_currency AND is_active;
