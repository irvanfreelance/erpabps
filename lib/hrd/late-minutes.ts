import type { SqlClient } from "@/lib/db";
import { sessionSchema } from "@/lib/hrd/attendance-sessions";
import { resolveSetting } from "@/lib/hrd/settings";
import { calculateLateMinutes, getWibParts, parseTimeToSeconds } from "@/lib/utils/date-wib";

/**
 * Batas menit telat yang dianggap "salah shift": crew masuk di jam shift lain yang berjalan di outlet
 * pada hari itu (mis. jadwal pagi 06:00 tapi masuk 11:25 untuk shift siang 11:30).
 */
export const SHIFT_MISMATCH_MINUTES = 180;

/**
 * Menit telat dihitung dari jadwal shift yang BERLAKU SAAT INI, bukan jadwal saat clock-in.
 * Aturan: hanya sesi 1; crew dapur, shift backup dan hari libur (OFF) tidak telat;
 * tanpa jadwal: office memakai jam mulai office (default 08:00), selain itu 0.
 * Kalau telat terhadap jadwal lebih dari SHIFT_MISMATCH_MINUTES, dibandingkan juga dengan jam mulai
 * shift lain di outlet yang sama pada hari itu (altStarts) dan diambil yang paling kecil.
 * Menit telat selalu dicatat sebagai informasi; dipotong atau tidak diatur oleh
 * setting attendance.late_deduction_mode saat payroll.
 */
export function computeLateMinutes(input: {
  employeeType: string | null;
  backup: boolean;
  sessionNo: number;
  startTime: string | null;
  officeStart: string | null;
  clockInAt: string | Date | null;
  dayOff?: boolean;
  altStarts?: (string | null)[] | null;
}) {
  if (!input.clockInAt) return 0;
  if (input.sessionNo > 1 || input.employeeType === "dapur" || input.backup || input.dayOff) return 0;
  let expected = input.startTime;
  if (!expected && input.employeeType === "office") expected = input.officeStart || "08:00:00";
  if (!expected) return 0;
  const at = input.clockInAt instanceof Date ? input.clockInAt : new Date(input.clockInAt);
  if (Number.isNaN(at.getTime())) return 0;
  const actual = getWibParts(at).totalSeconds;
  let late = calculateLateMinutes(actual, parseTimeToSeconds(expected));
  if (late > SHIFT_MISMATCH_MINUTES && input.altStarts?.length) {
    for (const alt of input.altStarts) {
      if (!alt) continue;
      late = Math.min(late, calculateLateMinutes(actual, parseTimeToSeconds(alt)));
    }
  }
  return late;
}

/** SQL fragment helper: jam mulai shift reguler (bukan OFF) yang berjalan di sebuah lokasi pada tanggal tertentu. */
export async function locationShiftStarts(sql: SqlClient, locationId: string | null, date: string): Promise<string[]> {
  if (!locationId) return [];
  const rows = (await sql`
    SELECT DISTINCT COALESCE(y.start_time, t.start_time)::text AS start_time
    FROM shift_assignments y
    JOIN shift_templates t ON t.id = y.shift_template_id
    JOIN employees e ON e.id = y.employee_id
    WHERE y.work_date = ${date}::date
      AND e.location_id = ${locationId}::bigint
      AND t.shift_kind = 'regular'
      AND t.code <> 'OFF'
      AND COALESCE(y.day_status, 'work') NOT LIKE 'off%'
  `) as { start_time: string | null }[];
  return rows.map((r) => r.start_time).filter((v): v is string => Boolean(v));
}

export type LateRecalcChange = {
  id: string;
  employeeId: string;
  attendanceDate: string;
  before: number;
  after: number;
  shiftAssignmentId: string | null;
};

type Row = {
  id: string;
  employee_id: string;
  attendance_date: string;
  clock_in_at: string | Date | null;
  late_minutes: number | null;
  shift_assignment_id: string | null;
  employee_type: string | null;
  position_id: string | null;
  location_id: string | null;
  sa_id: string | null;
  start_time: string | null;
  shift_kind: string | null;
  is_backup: boolean | null;
  day_off: boolean | null;
  alt_starts: string[] | null;
};

/**
 * Hitung ulang late_minutes sesi 1 untuk pasangan karyawan + tanggal (mis. setelah jadwal diubah).
 * Hanya UPDATE kolom late_minutes dan shift_assignment_id; tidak ada baris yang dihapus.
 * Setiap perubahan dicatat di audit_logs (value_before / value_after).
 */
export async function recalcLateMinutes(
  sql: SqlClient,
  pairs: { employeeId: string; date: string }[],
  opts: { userId?: string | null; dryRun?: boolean; source?: string } = {},
): Promise<LateRecalcChange[]> {
  const clean = pairs
    .filter((p) => /^\d+$/.test(String(p.employeeId)) && /^\d{4}-\d{2}-\d{2}$/.test(p.date))
    .map((p) => ({ employee_id: Number(p.employeeId), work_date: p.date }));
  if (clean.length === 0) return [];
  const legacy = (await sessionSchema(sql)) === "legacy";
  const rows = (await sql`
    SELECT a.id::text, a.employee_id::text, to_char(a.attendance_date, 'YYYY-MM-DD') AS attendance_date,
           a.clock_in_at, a.late_minutes, a.shift_assignment_id::text,
           e.employee_type, e.position_id::text, e.location_id::text,
           sa.id::text AS sa_id, COALESCE(sa.start_time::text, st.start_time::text) AS start_time,
           st.shift_kind, sa.is_backup,
           (st.code = 'OFF' OR COALESCE(sa.day_status, 'work') LIKE 'off%') AS day_off,
           (
             SELECT array_agg(DISTINCT COALESCE(y.start_time, t2.start_time)::text)
             FROM shift_assignments y
             JOIN shift_templates t2 ON t2.id = y.shift_template_id
             JOIN employees e2 ON e2.id = y.employee_id
             WHERE y.work_date = a.attendance_date
               AND e2.location_id = e.location_id
               AND t2.shift_kind = 'regular'
               AND t2.code <> 'OFF'
               AND COALESCE(y.day_status, 'work') NOT LIKE 'off%'
           ) AS alt_starts
    FROM attendances a
    JOIN jsonb_to_recordset(${JSON.stringify(clean)}::jsonb) AS p(employee_id bigint, work_date date)
      ON a.employee_id = p.employee_id AND a.attendance_date = p.work_date
    JOIN employees e ON e.id = a.employee_id
    LEFT JOIN LATERAL (
      SELECT x.id, x.start_time, x.shift_template_id, x.is_backup, x.day_status
      FROM shift_assignments x
      WHERE x.employee_id = a.employee_id AND x.work_date = a.attendance_date
      ORDER BY x.id DESC
      LIMIT 1
    ) sa ON TRUE
    LEFT JOIN shift_templates st ON st.id = sa.shift_template_id
    WHERE a.clock_in_at IS NOT NULL
      AND (${legacy} OR COALESCE((to_jsonb(a) ->> 'session_no')::int, 1) = 1)
  `) as Row[];

  const officeCache = new Map<string, string | null>();
  const changes: LateRecalcChange[] = [];
  for (const r of rows) {
    let officeStart: string | null = null;
    if (r.employee_type === "office" && !r.start_time) {
      const key = `${r.employee_id}|${r.attendance_date}`;
      if (!officeCache.has(key)) {
        const s = await resolveSetting(sql, "office.work_start_time", r.attendance_date, {
          employeeId: r.employee_id,
          positionId: r.position_id,
          locationId: r.location_id,
        });
        officeCache.set(key, s.value == null ? null : String(s.value));
      }
      officeStart = officeCache.get(key) ?? null;
    }
    const after = computeLateMinutes({
      employeeType: r.employee_type,
      backup: Boolean(r.is_backup) || r.shift_kind === "backup",
      sessionNo: 1,
      startTime: r.start_time,
      officeStart,
      clockInAt: r.clock_in_at,
      dayOff: Boolean(r.day_off),
      altStarts: r.alt_starts,
    });
    const before = Number(r.late_minutes ?? 0);
    if (after === before && (r.shift_assignment_id ?? null) === (r.sa_id ?? null)) continue;
    changes.push({
      id: r.id,
      employeeId: r.employee_id,
      attendanceDate: r.attendance_date,
      before,
      after,
      shiftAssignmentId: r.sa_id,
    });
  }
  if (opts.dryRun || changes.length === 0) return changes;

  const userId = opts.userId && /^\d+$/.test(opts.userId) && opts.userId !== "0" ? opts.userId : null;
  for (const c of changes) {
    await sql`
      UPDATE attendances
      SET late_minutes = ${c.after},
          shift_assignment_id = ${c.shiftAssignmentId}::bigint,
          updated_at = now()
      WHERE id = ${c.id}::bigint
    `;
    await sql`
      INSERT INTO audit_logs (user_id, action, entity_type, entity_id, field_changed, value_before, value_after, source)
      VALUES (
        ${userId}::bigint, 'recalc_late_minutes', 'attendance', ${c.id}, 'late_minutes',
        ${JSON.stringify({ late_minutes: c.before })}::jsonb,
        ${JSON.stringify({ late_minutes: c.after, shift_assignment_id: c.shiftAssignmentId })}::jsonb,
        ${opts.source ?? "schedule_change"}
      )
    `;
  }
  return changes;
}
