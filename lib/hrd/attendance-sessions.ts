import type { SqlClient } from "@/lib/db";
import { resolveSetting } from "@/lib/hrd/settings";

export type SessionSchema = "legacy" | "column" | "multi";

let cached: SessionSchema | null = null;

/** legacy: tanpa session_no. column: kolom ada tetapi unik lama masih menahan satu baris per hari. multi: sesi kedua diizinkan. */
export async function sessionSchema(sql: SqlClient): Promise<SessionSchema> {
  if (cached === "multi") return cached;
  const rows = await sql`
    SELECT
      EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'attendances' AND column_name = 'session_no'
      ) AS has_col,
      EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'uq_att_emp_date'
      ) AS has_old_unique
  `;
  const row = rows[0] as { has_col: boolean; has_old_unique: boolean } | undefined;
  const next: SessionSchema = !row?.has_col ? "legacy" : row.has_old_unique ? "column" : "multi";
  if (next === "multi") cached = next;
  return next;
}

export async function openSessionHours(
  sql: SqlClient,
  asOf: string,
  scope: { employeeId?: string | null; positionId?: string | null; locationId?: string | null; payGroupId?: string | null },
) {
  const resolved = await resolveSetting(sql, "attendance.open_session_hours", asOf, scope);
  const hours = Number(resolved.value);
  if (!Number.isFinite(hours) || hours < 1 || hours > 36) return 20;
  return Math.round(hours);
}

export type OpenSession = {
  id: string;
  attendance_date: string;
  session_no: number;
  clock_in_at: string;
};

export async function findOpenSession(sql: SqlClient, employeeId: string, hours: number): Promise<OpenSession | null> {
  const schema = await sessionSchema(sql);
  const rows =
    schema === "legacy"
      ? await sql`
          SELECT id::text, to_char(attendance_date, 'YYYY-MM-DD') AS attendance_date,
                 1 AS session_no, clock_in_at
          FROM attendances
          WHERE employee_id = ${employeeId}::bigint
            AND clock_in_at IS NOT NULL
            AND clock_out_at IS NULL
            AND clock_in_at > now() - (${hours}::int * INTERVAL '1 hour')
          ORDER BY clock_in_at DESC
          LIMIT 1
        `
      : await sql`
          SELECT id::text, to_char(attendance_date, 'YYYY-MM-DD') AS attendance_date,
                 COALESCE(session_no, 1) AS session_no, clock_in_at
          FROM attendances
          WHERE employee_id = ${employeeId}::bigint
            AND clock_in_at IS NOT NULL
            AND clock_out_at IS NULL
            AND clock_in_at > now() - (${hours}::int * INTERVAL '1 hour')
          ORDER BY clock_in_at DESC
          LIMIT 1
        `;
  return (rows[0] as OpenSession | undefined) ?? null;
}

export const MULTI_SESSION_SQL = `ALTER TABLE attendances ADD COLUMN IF NOT EXISTS session_no INTEGER NOT NULL DEFAULT 1;
CREATE UNIQUE INDEX IF NOT EXISTS uq_att_emp_date_session ON attendances (employee_id, attendance_date, session_no);
ALTER TABLE attendances DROP CONSTRAINT IF EXISTS uq_att_emp_date;`;

export function multiSessionRequiredMessage() {
  return `Sesi kedua pada hari yang sama belum bisa disimpan. Terapkan migrasi 0017_attendance_sessions.sql (kolom session_no dan lepas unik lama uq_att_emp_date) lalu coba lagi. Clock-out lintas tengah malam tetap jalan tanpa migrasi itu.`;
}
