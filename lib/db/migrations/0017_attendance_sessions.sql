-- Sesi absensi tambahan pada hari yang sama.
-- Aman untuk data yang sudah ada: baris lama mendapat session_no = 1.
-- Indeks unik baru dibuat DULU. Constraint unik lama (employee_id, attendance_date)
-- baru dilepas setelah itu, supaya tidak ada jendela tanpa keunikan.
-- Tidak ada DELETE, TRUNCATE, atau DROP tabel/kolom.

ALTER TABLE attendances
  ADD COLUMN IF NOT EXISTS session_no INTEGER NOT NULL DEFAULT 1;

CREATE UNIQUE INDEX IF NOT EXISTS uq_att_emp_date_session
  ON attendances (employee_id, attendance_date, session_no);

CREATE INDEX IF NOT EXISTS idx_att_open_session
  ON attendances (employee_id, clock_in_at DESC)
  WHERE clock_out_at IS NULL;

-- Unik lama hanya (employee_id, attendance_date) menolak sesi kedua.
-- Data tidak diubah. Indeks unik baru di atas sudah menahan duplikat sesi.
ALTER TABLE attendances DROP CONSTRAINT IF EXISTS uq_att_emp_date;

INSERT INTO setting_definitions (key, category, label, value_type, default_value, allowed_scopes, is_locked)
VALUES (
  'attendance.open_session_hours',
  'attendance',
  'Batas jam sesi absensi masih terbuka (untuk pulang lintas tengah malam)',
  'integer',
  '{"v":20}',
  '{org}',
  FALSE
)
ON CONFLICT (key) DO NOTHING;

INSERT INTO setting_values (
  definition_id, scope_type, scope_id, value, effective_from, status, source_ref, reason, created_by
)
SELECT d.id, 'org', NULL, '{"v":20}'::jsonb, DATE '2026-11-01', 'active', '0017_attendance_sessions',
       'Batas sesi terbuka lintas hari',
       (SELECT id FROM users ORDER BY id LIMIT 1)
FROM setting_definitions d
WHERE d.key = 'attendance.open_session_hours'
  AND EXISTS (SELECT 1 FROM users)
  AND NOT EXISTS (
    SELECT 1 FROM setting_values v
    WHERE v.definition_id = d.id AND v.scope_type = 'org' AND v.status = 'active'
  );
