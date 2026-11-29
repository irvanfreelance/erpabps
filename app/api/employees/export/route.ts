import { NextResponse } from "next/server";
import { guard } from "@/lib/api/guard";
import { getDb } from "@/lib/db";
import { visibleEmployeeIds } from "@/lib/hrd/scope";
import { jsonSafe } from "@/lib/utils/serialize";

export async function GET() {
  const g = await guard("employees", "read");
  if (g.error) return g.error;
  const sql = getDb();
  const ids = await visibleEmployeeIds(sql, g.session!.user);
  const isSuperadmin = g.session!.user.role === "superadmin";

  const [empRows, compDefs, empComps] = await Promise.all([
    sql`
      SELECT e.id::text, e.full_name, e.employee_number, e.email,
             e.employee_type, e.record_status, e.in_payroll,
             to_char(e.join_date, 'YYYY-MM-DD') AS join_date,
             e.daily_rate::text,
             e.can_clock_outside_radius,
             p.name AS position_name,
             r.name AS rank_name,
             l.name AS location_name,
             pg.name AS pay_group_name,
             sup.full_name AS supervisor_name
      FROM employees e
      LEFT JOIN positions p ON p.id = e.position_id
      LEFT JOIN ranks r ON r.id = e.rank_id
      LEFT JOIN locations l ON l.id = e.location_id
      LEFT JOIN pay_groups pg ON pg.id = e.pay_group_id
      LEFT JOIN employees sup ON sup.id = e.supervisor_employee_id
      WHERE e.deleted_at IS NULL
        AND (${ids}::bigint[] IS NULL OR e.id = ANY(${ids}::bigint[]))
      ORDER BY e.full_name
    `,
    sql`
      SELECT id::text, code, name, component_type
      FROM salary_components
      WHERE deleted_at IS NULL
      ORDER BY id
    `,
    sql`
      SELECT DISTINCT ON (esc.employee_id, esc.salary_component_id)
             esc.employee_id::text,
             sc.code,
             esc.amount::text
      FROM employee_salary_components esc
      JOIN salary_components sc ON sc.id = esc.salary_component_id
      WHERE (${ids}::bigint[] IS NULL OR esc.employee_id = ANY(${ids}::bigint[]))
        AND (esc.effective_until IS NULL OR esc.effective_until > CURRENT_DATE)
      ORDER BY esc.employee_id, esc.salary_component_id, esc.effective_from DESC, esc.id DESC
    `,
  ]);

  const compMap = new Map<string, Record<string, number>>();
  for (const c of empComps as { employee_id: string; code: string; amount: string }[]) {
    const cur = compMap.get(c.employee_id) ?? {};
    cur[`comp_${c.code}`] = Number(c.amount);
    compMap.set(c.employee_id, cur);
  }

  const columns: { key: string; label: string }[] = [
    { key: "employee_number", label: "Nomor" },
    { key: "full_name", label: "Nama Lengkap" },
    { key: "email", label: "Email" },
    { key: "position_name", label: "Jabatan" },
    { key: "rank_name", label: "Pangkat" },
    { key: "location_name", label: "Lokasi" },
    { key: "pay_group_name", label: "Kelompok Gaji" },
    { key: "supervisor_name", label: "Atasan" },
    { key: "employee_type", label: "Jenis Karyawan" },
    { key: "join_date", label: "Tanggal Bergabung" },
    { key: "daily_rate", label: "Tarif Harian" },
    { key: "record_status", label: "Status Data" },
    { key: "in_payroll", label: "Ikut Payroll" },
    { key: "can_clock_outside_radius", label: "Boleh Luar Radius" },
  ];

  for (const cd of compDefs as { code: string; name: string }[]) {
    columns.push({ key: `comp_${cd.code}`, label: `${cd.name} (${cd.code})` });
  }

  const rows = (empRows as Record<string, unknown>[]).map((e) => {
    const comps = compMap.get(String(e.id)) ?? {};
    const out: Record<string, unknown> = {
      employee_number: e.employee_number ?? "",
      full_name: e.full_name ?? "",
      email: isSuperadmin ? e.email ?? "" : "",
      position_name: e.position_name ?? "",
      rank_name: e.rank_name ?? "",
      location_name: e.location_name ?? "",
      pay_group_name: e.pay_group_name ?? "",
      supervisor_name: e.supervisor_name ?? "",
      employee_type: e.employee_type ?? "",
      join_date: e.join_date ?? "",
      daily_rate: e.daily_rate ? Number(e.daily_rate) : "",
      record_status: e.record_status ?? "",
      in_payroll: e.in_payroll ? "Ya" : "Tidak",
      can_clock_outside_radius: e.can_clock_outside_radius ? "Ya" : "Tidak",
    };
    for (const cd of compDefs as { code: string }[]) {
      const k = `comp_${cd.code}`;
      out[k] = comps[k] !== undefined ? comps[k] : "";
    }
    return out;
  });

  return NextResponse.json(jsonSafe({ columns, rows }));
}
