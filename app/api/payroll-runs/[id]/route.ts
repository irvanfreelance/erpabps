import { NextResponse } from "next/server";
import { guard } from "@/lib/api/guard";
import { getDb } from "@/lib/db";
import { logAudit } from "@/lib/db/audit";
import { approveRun, calculateRun } from "@/lib/hrd/payroll";
import { visibleEmployeeIds } from "@/lib/hrd/scope";
import { jsonSafe } from "@/lib/utils/serialize";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard("payroll-runs", "read");
  if (g.error) return g.error;
  const { id } = await ctx.params;
  const sql = getDb();
  const ids = await visibleEmployeeIds(sql, g.session!.user);
  const run = await sql`
    SELECT r.*,
           to_char(r.period_start, 'YYYY-MM-DD') AS period_start,
           to_char(r.period_end, 'YYYY-MM-DD') AS period_end,
           g.name AS pay_group_name
    FROM payroll_runs r
    JOIN pay_groups g ON g.id = r.pay_group_id WHERE r.id = ${id}::bigint
  `;
  if (!run[0]) return NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });
  const items = await sql`
    SELECT i.id, i.employee_id, e.full_name, e.daily_rate, i.payable_minutes, i.late_minutes, i.earnings_total, i.deduction_total, i.net_pay
    FROM payroll_items i
    JOIN employees e ON e.id = i.employee_id
    WHERE i.payroll_run_id = ${id}::bigint
      AND (${ids}::bigint[] IS NULL OR i.employee_id = ANY(${ids}::bigint[]))
    ORDER BY e.full_name
  `;

  const runRow = run[0] as { pay_frequency: string; period_start: string; period_end: string; pay_group_id: string };
  let itemDetails: { payroll_item_id: string; component_code: string; quantity: string; unit_rate: string; amount: string }[] = [];
  let dailyLogs: {
    attendance_date: string;
    employee_id: string;
    full_name: string;
    daily_rate: string | null;
    clock_in_wib: string | null;
    clock_out_wib: string | null;
    payable_minutes: number;
    clock_in_at: string | null;
    clock_out_at: string | null;
    late_minutes?: number;
  }[] = [];

  itemDetails = (await sql`
    SELECT d.payroll_item_id, d.component_code, d.quantity, d.unit_rate, d.amount
    FROM payroll_item_details d
    JOIN payroll_items i ON i.id = d.payroll_item_id
    WHERE i.payroll_run_id = ${id}::bigint
  `) as typeof itemDetails;

  dailyLogs = (await sql`
    SELECT to_char(a.attendance_date, 'YYYY-MM-DD') AS attendance_date,
           a.employee_id, e.full_name, e.daily_rate,
           to_char(a.clock_in_at AT TIME ZONE 'Asia/Jakarta', 'HH24:MI') AS clock_in_wib,
           to_char(a.clock_out_at AT TIME ZONE 'Asia/Jakarta', 'HH24:MI') AS clock_out_wib,
           a.payable_minutes, a.late_minutes, a.clock_in_at, a.clock_out_at
    FROM attendances a
    JOIN employees e ON e.id = a.employee_id
    WHERE e.pay_group_id = ${runRow.pay_group_id}::bigint
      AND e.deleted_at IS NULL
      AND e.in_payroll = TRUE
      AND a.attendance_date BETWEEN ${runRow.period_start}::date AND ${runRow.period_end}::date
      AND (${ids}::bigint[] IS NULL OR a.employee_id = ANY(${ids}::bigint[]))
    ORDER BY e.full_name ASC, a.attendance_date ASC
  `) as typeof dailyLogs;

  return NextResponse.json(jsonSafe({ run: run[0], items, itemDetails, dailyLogs }));
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await req.json();
  const sql = getDb();
  if (body?.action === "approve") {
    const g = await guard("payroll-runs", "approve");
    if (g.error) return g.error;
    const result = await approveRun(sql, id);
    await logAudit({ userId: g.session!.user.id, action: "approve", entityType: "payroll_run", entityId: id });
    return NextResponse.json(result);
  }
  const g = await guard("payroll-runs", "update");
  if (g.error) return g.error;
  const result = await calculateRun(sql, id, g.session!.user.id);
  await logAudit({ userId: g.session!.user.id, action: "calculate", entityType: "payroll_run", entityId: id });
  return NextResponse.json(result);
}
