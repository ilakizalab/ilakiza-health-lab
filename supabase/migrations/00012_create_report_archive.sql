
-- Report archive table: stores metadata for generated reports
CREATE TABLE report_archive (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_type     text NOT NULL,              -- 'daily' | 'weekly' | 'monthly' | 'range' | 'patient_register'
  report_label    text NOT NULL,              -- human readable, e.g. "Daily Report - 03 Jun 2026"
  date_from       date NOT NULL,
  date_to         date NOT NULL,
  generated_by    uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  generated_by_name text,
  row_count       integer NOT NULL DEFAULT 0,
  file_name       text NOT NULL,
  file_format     text NOT NULL,             -- 'pdf' | 'xlsx' | 'csv'
  file_size       integer NOT NULL DEFAULT 0,
  storage_path    text,                      -- path in 'report-archives' bucket (nullable for CSV)
  metadata        jsonb,                     -- extra data: top tests, summary totals, etc.
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX report_archive_type_idx      ON report_archive(report_type);
CREATE INDEX report_archive_created_idx   ON report_archive(created_at DESC);
CREATE INDEX report_archive_generated_idx ON report_archive(generated_by);

ALTER TABLE report_archive ENABLE ROW LEVEL SECURITY;

-- Only admins can manage the archive
CREATE POLICY "admin_full_report_archive"
  ON report_archive FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'));

-- Technicians can read non-financial archive entries
CREATE POLICY "technician_read_lab_reports"
  ON report_archive FOR SELECT TO authenticated
  USING (
    report_type IN ('patient_register')
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
  );
