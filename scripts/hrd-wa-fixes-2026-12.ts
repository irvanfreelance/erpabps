/**
 * Perbaikan data HRD dari grup WA (Des 2026). DEFAULT DRY-RUN: tidak menulis apa pun.
 *
 *   npx tsx scripts/hrd-wa-fixes-2026-12.ts --from=2026-12-01 --to=2026-12-31          # lihat rencana
 *   npx tsx scripts/hrd-wa-fixes-2026-12.ts --from=2026-12-01 --to=2026-12-31 --apply  # tulis
 *
 * 1. Hitung ulang late_minutes sesi 1 dari jadwal shift yang berlaku sekarang
 *    (jadwal yang diubah setelah karyawan absen membuat menit telat tersimpan salah).
 * 2. Tarif lembur pengajuan pending/approved disamakan dengan setting overtime.hourly_rate
 *    (dulu selalu Rp25.000 karena setting tidak terbaca). Lembur pada periode payroll yang sudah
 *    approved/paid dilewati.
 * Hanya UPDATE + audit_logs. Tidak ada DELETE / TRUNCATE / DROP.
 * Setelah --apply, hitung ulang run payroll yang masih "calculated" lewat aplikasi.
 */
import { neon } from "@neondatabase/serverless";
import dotenv from "dotenv";
import { recalcLateMinutes } from "../lib/hrd/late-minutes";
import { resolveSetting } from "../lib/hrd/settings";

dotenv.config({ path: ".env.local" });
dotenv.config();

function arg(name: string) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : undefined;
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL belum di-set");
  const from = arg("from") ?? "2026-12-01";
  const to = arg("to") ?? "2026-12-31";
  const apply = process.argv.includes("--apply");
  const sql = neon(url);
  console.log(`Mode: ${apply ? "APPLY" : "DRY-RUN"} | rentang ${from} s/d ${to}`);

  const pairs = (await sql`
    SELECT DISTINCT a.employee_id::text AS "employeeId", to_char(a.attendance_date, 'YYYY-MM-DD') AS date
    FROM attendances a
    WHERE a.attendance_date BETWEEN ${from}::date AND ${to}::date AND a.clock_in_at IS NOT NULL
  `) as { employeeId: string; date: string }[];
  const late = await recalcLateMinutes(sql, pairs, { dryRun: !apply, source: "script_hrd_wa_2026_12" });
  const nums = new Map(
    ((await sql`SELECT id::text, employee_number FROM employees`) as { id: string; employee_number: string }[]).map((e) => [
      e.id,
      e.employee_number,
    ]),
  );
  console.log(`\n[1] Menit telat berubah: ${late.length} baris`);
  for (const c of late) {
    console.log(`  ${nums.get(c.employeeId) ?? c.employeeId} ${c.attendanceDate}: ${c.before} -> ${c.after} mnt`);
  }

  const ots = (await sql`
    SELECT o.id::text, o.employee_id::text, to_char(o.overtime_date, 'YYYY-MM-DD') AS overtime_date,
           o.flat_rate, o.status, e.position_id::text, e.location_id::text, e.pay_group_id::text
    FROM overtime_requests o
    JOIN employees e ON e.id = o.employee_id
    WHERE o.overtime_date BETWEEN ${from}::date AND ${to}::date
      AND o.status IN ('pending', 'approved')
      AND NOT EXISTS (
        SELECT 1 FROM payroll_runs r
        WHERE r.pay_group_id = e.pay_group_id
          AND r.status IN ('approved', 'paid')
          AND o.overtime_date BETWEEN r.period_start AND r.period_end
      )
  `) as {
    id: string;
    employee_id: string;
    overtime_date: string;
    flat_rate: string;
    status: string;
    position_id: string | null;
    location_id: string | null;
    pay_group_id: string | null;
  }[];
  let otChanged = 0;
  console.log(`\n[2] Tarif lembur`);
  for (const o of ots) {
    const s = await resolveSetting(sql, "overtime.hourly_rate", o.overtime_date, {
      employeeId: o.employee_id,
      positionId: o.position_id,
      locationId: o.location_id,
      payGroupId: o.pay_group_id,
    });
    const rate = Number(s.value);
    if (!Number.isFinite(rate) || rate <= 0 || rate === Number(o.flat_rate)) continue;
    otChanged += 1;
    console.log(`  lembur #${o.id} ${nums.get(o.employee_id) ?? o.employee_id} ${o.overtime_date} (${o.status}): ${Number(o.flat_rate)} -> ${rate}/jam`);
    if (!apply) continue;
    await sql`UPDATE overtime_requests SET flat_rate = ${rate} WHERE id = ${o.id}::bigint`;
    await sql`
      INSERT INTO audit_logs (action, entity_type, entity_id, field_changed, value_before, value_after, source)
      VALUES ('rerate_overtime', 'overtime_request', ${o.id}::bigint, 'flat_rate',
              ${JSON.stringify({ flat_rate: Number(o.flat_rate) })}::jsonb,
              ${JSON.stringify({ flat_rate: rate })}::jsonb, 'script_hrd_wa_2026_12')
    `;
  }
  console.log(`  total ${otChanged} pengajuan`);
  if (!apply) console.log("\nDRY-RUN: tidak ada yang ditulis. Tambah --apply untuk menulis.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
