-- 0018: crew outlet (pay group MONTHLY_OUTLET) tidak kena potongan telat.
-- Permintaan grup WA HRD 7 Des 2026 (Pak Wito, dikonfirmasi Bu Atik): "Ga ada potongan".
-- Aman untuk data asli: TIDAK ada DELETE / TRUNCATE / DROP.
-- Baris aturan lama (per_minute) tidak dihapus, hanya ditutup effective_to = tanggal efektif baru,
-- lalu aturan baru "none" ditambahkan. Menit telat tetap tercatat sebagai informasi.
-- Idempoten: aman dijalankan ulang.

UPDATE setting_values v
SET effective_to = DATE '2026-12-01'
FROM setting_definitions d, pay_groups g
WHERE v.definition_id = d.id
  AND d.key = 'attendance.late_deduction_mode'
  AND v.scope_type = 'pay_group'
  AND v.scope_id = g.id
  AND g.code = 'MONTHLY_OUTLET'
  AND v.status = 'active'
  AND v.effective_from < DATE '2026-12-01'
  AND (v.effective_to IS NULL OR v.effective_to > DATE '2026-12-01');

INSERT INTO setting_values (
  definition_id, scope_type, scope_id, value, effective_from, status, source_ref, reason, created_by
)
SELECT d.id, 'pay_group', g.id, '{"v":"none"}'::jsonb, DATE '2026-12-01', 'active',
       '0018_outlet_no_late_deduction',
       'WA HRD 7 Des 2026: crew outlet telat tidak dipotong',
       (SELECT id FROM users ORDER BY id LIMIT 1)
FROM setting_definitions d
JOIN pay_groups g ON g.code = 'MONTHLY_OUTLET'
WHERE d.key = 'attendance.late_deduction_mode'
  AND NOT EXISTS (
    SELECT 1 FROM setting_values x
    WHERE x.definition_id = d.id
      AND x.scope_type = 'pay_group'
      AND x.scope_id = g.id
      AND x.status = 'active'
      AND x.effective_from = DATE '2026-12-01'
  );
