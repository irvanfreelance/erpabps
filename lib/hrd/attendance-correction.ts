import type { SqlClient } from "@/lib/db";
import { multiSessionRequiredMessage, sessionSchema } from "@/lib/hrd/attendance-sessions";
import { resolveSetting } from "@/lib/hrd/settings";
import { computeLateMinutes, locationShiftStarts } from "@/lib/hrd/late-minutes";

export class CorrectionError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export type CorrectionInput = {
  employeeId: string;
  attendanceDate: string;
  clockInAt: string;
  clockOutAt: string | null;
  sessionNo?: number;
};

export function addCalendarDay(isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

/** Jam keluar yang lebih kecil dari jam masuk berarti hari berikutnya. */
export function normalizeClockOut(clockInAt: string, clockOutAt: string | null) {
  if (!clockOutAt) return null;
  if (Date.parse(clockOutAt) > Date.parse(clockInAt)) return clockOutAt;
  const match = clockOutAt.match(/^(\d{4}-\d{2}-\d{2})T(.+)$/);
  if (!match) throw new CorrectionError(400, "Jam keluar tidak dapat dibaca");
  const shifted = `${addCalendarDay(match[1])}T${match[2]}`;
  if (!(Date.parse(shifted) > Date.parse(clockInAt))) {
    throw new CorrectionError(400, "Jam keluar harus setelah jam masuk");
  }
  return shifted;
}

export type CorrectionSaved = {
  id: string;
  employeeId: string;
  attendanceDate: string;
  sessionNo: number;
  lateMinutes: number;
  payableMinutes: number;
};

type EmpRow = {
  id: string;
  employee_type: string | null;
  position_id: string | null;
  location_id: string | null;
  pay_group_id: string | null;
};

function wibClock(iso: string) {
  const match = iso.match(/T(\d{2}:\d{2}(?::\d{2})?)/);
  if (!match) return "00:00:00";
  return match[1].length === 5 ? `${match[1]}:00` : match[1];
}

function payableMinutes(clockInAt: string, clockOutAt: string | null) {
  if (!clockOutAt) return 0;
  const diff = Math.round((Date.parse(clockOutAt) - Date.parse(clockInAt)) / 60000);
  return Math.max(0, diff);
}

/**
 * Telat mengikuti clock-in: dapur dan shift backup tidak dipotong,
 * selain itu dibanding jam shift atau jam mulai office (dicatat walau mode "none").
 */
export function lateMinutesForCorrection(input: {
  employeeType: string | null;
  backup: boolean;
  lateMode?: unknown;
  startTime: string | null;
  officeStart: string | null;
  clockInAt: string;
  dayOff?: boolean;
  altStarts?: string[];
}) {
  // lateMode tidak lagi membuat telat = 0: menit telat dicatat sebagai informasi,
  // potongan diatur oleh attendance.late_deduction_mode saat payroll.
  // Jam tanpa zona waktu dianggap jam WIB (sama seperti wibClock sebelumnya).
  const hasZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(input.clockInAt);
  const clockInAt = hasZone ? input.clockInAt : `${input.clockInAt.slice(0, 10)}T${wibClock(input.clockInAt)}+07:00`;
  return computeLateMinutes({
    employeeType: input.employeeType,
    backup: input.backup,
    sessionNo: 1,
    startTime: input.startTime,
    officeStart: input.officeStart,
    clockInAt,
    dayOff: input.dayOff,
    altStarts: input.altStarts,
  });
}

export async function saveAttendanceCorrections(
  sql: SqlClient,
  actorId: string,
  reason: string,
  rows: CorrectionInput[],
): Promise<CorrectionSaved[]> {
  if (!/^\d+$/.test(actorId)) throw new CorrectionError(400, "Pengguna pencatat tidak valid");
  if (rows.length === 0) throw new CorrectionError(400, "Tidak ada baris yang disimpan");

  const seen = new Set<string>();
  for (const row of rows) {
    const sessionNo = row.sessionNo && row.sessionNo > 0 ? row.sessionNo : 1;
    row.sessionNo = sessionNo;
    row.clockOutAt = normalizeClockOut(row.clockInAt, row.clockOutAt);
    const key = `${row.employeeId}|${row.attendanceDate}|${sessionNo}`;
    if (seen.has(key)) {
      throw new CorrectionError(400, `Karyawan ${row.employeeId} pada ${row.attendanceDate} dikirim dua kali`);
    }
    seen.add(key);
  }

  const employeeIds = [...new Set(rows.map((row) => row.employeeId))];
  const employees = (await sql`
    SELECT id::text, employee_type, position_id::text, location_id::text, pay_group_id::text
    FROM employees
    WHERE id = ANY(${employeeIds}::bigint[])
  `) as EmpRow[];
  const byId = new Map(employees.map((emp) => [emp.id, emp]));
  const missing = employeeIds.filter((id) => !byId.has(id));
  if (missing.length > 0) {
    throw new CorrectionError(400, "Ada karyawan yang tidak ditemukan");
  }

  const pairs = rows.map((row) => ({ employee_id: Number(row.employeeId), work_date: row.attendanceDate }));
  const shifts = (await sql`
    SELECT DISTINCT ON (sa.employee_id, sa.work_date)
           sa.employee_id::text AS employee_id,
           to_char(sa.work_date, 'YYYY-MM-DD') AS work_date,
           st.shift_kind,
           st.code,
           sa.day_status,
           sa.is_backup,
           COALESCE(sa.start_time::text, st.start_time::text) AS start_time
    FROM shift_assignments sa
    JOIN shift_templates st ON st.id = sa.shift_template_id
    JOIN jsonb_to_recordset(${JSON.stringify(pairs)}::jsonb) AS p(employee_id bigint, work_date date)
      ON sa.employee_id = p.employee_id AND sa.work_date = p.work_date
    ORDER BY sa.employee_id, sa.work_date, sa.id DESC
  `) as Array<{
    employee_id: string;
    work_date: string;
    shift_kind: string | null;
    code: string | null;
    day_status: string | null;
    is_backup: boolean;
    start_time: string | null;
  }>;
  const shiftByKey = new Map(shifts.map((shift) => [`${shift.employee_id}|${shift.work_date}`, shift]));

  const lateCache = new Map<string, unknown>();
  const officeCache = new Map<string, string | null>();
  const payload = [];

  for (const row of rows) {
    const emp = byId.get(row.employeeId)!;
    const shift = shiftByKey.get(`${row.employeeId}|${row.attendanceDate}`);
    const lateKey = `${emp.id}|${row.attendanceDate}`;
    if (!lateCache.has(lateKey)) {
      const resolved = await resolveSetting(sql, "attendance.late_deduction_mode", row.attendanceDate, {
        employeeId: emp.id,
        positionId: emp.position_id,
        locationId: emp.location_id,
        payGroupId: emp.pay_group_id,
      });
      lateCache.set(lateKey, resolved.value);
    }
    let officeStart: string | null = null;
    if (emp.employee_type === "office" && !shift?.start_time) {
      if (!officeCache.has(lateKey)) {
        const resolved = await resolveSetting(sql, "office.work_start_time", row.attendanceDate, {
          employeeId: emp.id,
          positionId: emp.position_id,
          locationId: emp.location_id,
        });
        officeCache.set(lateKey, resolved.value == null ? null : String(resolved.value));
      }
      officeStart = officeCache.get(lateKey) ?? null;
    }
    const sessionNo = row.sessionNo ?? 1;
    const lateMinutes =
      sessionNo > 1
        ? 0
        : lateMinutesForCorrection({
            employeeType: emp.employee_type,
            backup: Boolean(shift?.is_backup) || shift?.shift_kind === "backup",
            lateMode: lateCache.get(lateKey),
            startTime: shift?.start_time ?? null,
            officeStart,
            clockInAt: row.clockInAt,
            dayOff: shift ? shift.code === "OFF" || String(shift.day_status ?? "work").startsWith("off") : false,
            altStarts: await locationShiftStarts(sql, emp.location_id, row.attendanceDate),
          });
    payload.push({
      employee_id: Number(row.employeeId),
      location_id: emp.location_id ? Number(emp.location_id) : null,
      attendance_date: row.attendanceDate,
      session_no: sessionNo,
      clock_in_at: row.clockInAt,
      clock_out_at: row.clockOutAt,
      late_minutes: lateMinutes,
      payable_minutes: payableMinutes(row.clockInAt, row.clockOutAt),
      reason,
    });
  }

  const schema = await sessionSchema(sql);
  if (schema !== "multi" && payload.some((row) => Number(row.session_no) > 1)) {
    throw new CorrectionError(409, multiSessionRequiredMessage());
  }

  const saved = (schema !== "multi"
    ? await sql`
        WITH input AS (
          SELECT *
          FROM jsonb_to_recordset(${JSON.stringify(payload)}::jsonb) AS x(
            employee_id bigint,
            location_id bigint,
            attendance_date date,
            clock_in_at timestamptz,
            clock_out_at timestamptz,
            session_no int,
            late_minutes int,
            payable_minutes int,
            reason text
          )
        ),
        previous AS (
          SELECT a.employee_id, a.attendance_date, a.clock_in_at, a.clock_out_at, a.status, a.clock_in_status,
                 a.late_minutes, a.payable_minutes, a.backdate_reason, a.recorded_by
          FROM attendances a
          JOIN input ON input.employee_id = a.employee_id AND input.attendance_date = a.attendance_date
        ),
        upserted AS (
          INSERT INTO attendances (
            employee_id, location_id, attendance_date, clock_in_at, clock_out_at,
            status, clock_in_status, backdate_reason, recorded_by, late_minutes, payable_minutes
          )
          SELECT employee_id, location_id, attendance_date, clock_in_at, clock_out_at,
                 'present', 'hr_backdate', reason, ${actorId}::bigint, late_minutes, payable_minutes
          FROM input
          ON CONFLICT (employee_id, attendance_date) DO UPDATE SET
            clock_in_at = EXCLUDED.clock_in_at,
            clock_out_at = EXCLUDED.clock_out_at,
            clock_in_status = 'hr_backdate',
            backdate_reason = EXCLUDED.backdate_reason,
            recorded_by = EXCLUDED.recorded_by,
            late_minutes = EXCLUDED.late_minutes,
            payable_minutes = EXCLUDED.payable_minutes,
            updated_at = now()
          RETURNING id, employee_id, attendance_date, clock_in_at, clock_out_at, status, clock_in_status,
                    late_minutes, payable_minutes, backdate_reason, recorded_by
        ),
        audited AS (
          INSERT INTO audit_logs (user_id, action, entity_type, entity_id, value_before, value_after, source)
          SELECT ${actorId}::bigint, 'backdate', 'attendance', upserted.id,
                 CASE WHEN previous.employee_id IS NULL THEN NULL ELSE jsonb_build_object(
                   'clock_in_at', previous.clock_in_at,
                   'clock_out_at', previous.clock_out_at,
                   'status', previous.status,
                   'clock_in_status', previous.clock_in_status,
                   'late_minutes', previous.late_minutes,
                   'payable_minutes', previous.payable_minutes,
                   'backdate_reason', previous.backdate_reason,
                   'recorded_by', previous.recorded_by
                 ) END,
                 jsonb_build_object(
                   'clock_in_at', upserted.clock_in_at,
                   'clock_out_at', upserted.clock_out_at,
                   'status', upserted.status,
                   'clock_in_status', upserted.clock_in_status,
                   'late_minutes', upserted.late_minutes,
                   'payable_minutes', upserted.payable_minutes,
                   'backdate_reason', upserted.backdate_reason,
                   'recorded_by', upserted.recorded_by,
                   'reason', input.reason
                 ),
                 'web_app'
          FROM upserted
          JOIN input ON input.employee_id = upserted.employee_id AND input.attendance_date = upserted.attendance_date
          LEFT JOIN previous ON previous.employee_id = upserted.employee_id AND previous.attendance_date = upserted.attendance_date
          RETURNING entity_id
        )
        SELECT upserted.id::text AS id, upserted.employee_id::text AS employee_id,
               to_char(upserted.attendance_date, 'YYYY-MM-DD') AS attendance_date,
               1 AS session_no, upserted.late_minutes, upserted.payable_minutes
        FROM upserted
        WHERE (SELECT count(*) FROM audited) = (SELECT count(*) FROM upserted)
      `
    : await sql`
        WITH input AS (
          SELECT *
          FROM jsonb_to_recordset(${JSON.stringify(payload)}::jsonb) AS x(
            employee_id bigint,
            location_id bigint,
            attendance_date date,
            clock_in_at timestamptz,
            clock_out_at timestamptz,
            session_no int,
            late_minutes int,
            payable_minutes int,
            reason text
          )
        ),
        previous AS (
          SELECT a.employee_id, a.attendance_date, COALESCE(a.session_no, 1) AS session_no,
                 a.clock_in_at, a.clock_out_at, a.status, a.clock_in_status,
                 a.late_minutes, a.payable_minutes, a.backdate_reason, a.recorded_by
          FROM attendances a
          JOIN input ON input.employee_id = a.employee_id
            AND input.attendance_date = a.attendance_date
            AND COALESCE(a.session_no, 1) = input.session_no
        ),
        upserted AS (
          INSERT INTO attendances (
            employee_id, location_id, attendance_date, session_no, clock_in_at, clock_out_at,
            status, clock_in_status, backdate_reason, recorded_by, late_minutes, payable_minutes
          )
          SELECT employee_id, location_id, attendance_date, session_no, clock_in_at, clock_out_at,
                 'present', 'hr_backdate', reason, ${actorId}::bigint, late_minutes, payable_minutes
          FROM input
          ON CONFLICT (employee_id, attendance_date, session_no) DO UPDATE SET
            clock_in_at = EXCLUDED.clock_in_at,
            clock_out_at = EXCLUDED.clock_out_at,
            clock_in_status = 'hr_backdate',
            backdate_reason = EXCLUDED.backdate_reason,
            recorded_by = EXCLUDED.recorded_by,
            late_minutes = EXCLUDED.late_minutes,
            payable_minutes = EXCLUDED.payable_minutes,
            updated_at = now()
          RETURNING id, employee_id, attendance_date, session_no, clock_in_at, clock_out_at, status, clock_in_status,
                    late_minutes, payable_minutes, backdate_reason, recorded_by
        ),
        audited AS (
          INSERT INTO audit_logs (user_id, action, entity_type, entity_id, value_before, value_after, source)
          SELECT ${actorId}::bigint, 'backdate', 'attendance', upserted.id,
                 CASE WHEN previous.employee_id IS NULL THEN NULL ELSE jsonb_build_object(
                   'clock_in_at', previous.clock_in_at,
                   'clock_out_at', previous.clock_out_at,
                   'status', previous.status,
                   'clock_in_status', previous.clock_in_status,
                   'late_minutes', previous.late_minutes,
                   'payable_minutes', previous.payable_minutes,
                   'backdate_reason', previous.backdate_reason,
                   'recorded_by', previous.recorded_by
                 ) END,
                 jsonb_build_object(
                   'clock_in_at', upserted.clock_in_at,
                   'clock_out_at', upserted.clock_out_at,
                   'status', upserted.status,
                   'clock_in_status', upserted.clock_in_status,
                   'late_minutes', upserted.late_minutes,
                   'payable_minutes', upserted.payable_minutes,
                   'backdate_reason', upserted.backdate_reason,
                   'recorded_by', upserted.recorded_by,
                   'session_no', upserted.session_no,
                   'reason', input.reason
                 ),
                 'web_app'
          FROM upserted
          JOIN input ON input.employee_id = upserted.employee_id
            AND input.attendance_date = upserted.attendance_date
            AND input.session_no = upserted.session_no
          LEFT JOIN previous ON previous.employee_id = upserted.employee_id
            AND previous.attendance_date = upserted.attendance_date
            AND previous.session_no = upserted.session_no
          RETURNING entity_id
        )
        SELECT upserted.id::text AS id, upserted.employee_id::text AS employee_id,
               to_char(upserted.attendance_date, 'YYYY-MM-DD') AS attendance_date,
               upserted.session_no, upserted.late_minutes, upserted.payable_minutes
        FROM upserted
        WHERE (SELECT count(*) FROM audited) = (SELECT count(*) FROM upserted)
      `) as Array<{
    id: string;
    employee_id: string;
    attendance_date: string;
    session_no: number;
    late_minutes: number;
    payable_minutes: number;
  }>;

  return saved.map((row) => ({
    id: row.id,
    employeeId: row.employee_id,
    attendanceDate: row.attendance_date,
    sessionNo: Number(row.session_no ?? 1),
    lateMinutes: Number(row.late_minutes),
    payableMinutes: Number(row.payable_minutes),
  }));
}
