import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { checkPermission } from "@/lib/auth/rbac";
import { getServerSession } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { visibleEmployeeIds } from "@/lib/hrd/scope";
import type { Role } from "@/types/auth";

export const metadata = { title: "Detail Kehadiran Slip Gaji" };

function fmtRp(n: number) {
  return `Rp ${Math.round(n).toLocaleString("id-ID")}`;
}

export default async function PayslipAttendancePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getServerSession();
  if (!session) redirect("/login");
  if (!checkPermission(session.user.role as Role, "payslips", "read")) {
    redirect("/payslips");
  }

  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();

  const sql = getDb();
  const ids = await visibleEmployeeIds(sql, session.user);

  const itemRows = (await sql`
    SELECT pi.id::text, pi.employee_id::text, e.full_name, e.employee_number,
           e.daily_rate::text,
           to_char(pr.period_start, 'YYYY-MM-DD') AS period_start,
           to_char(pr.period_end, 'YYYY-MM-DD') AS period_end,
           pr.pay_frequency,
           pg.name AS pay_group_name
    FROM payroll_items pi
    JOIN payroll_runs pr ON pr.id = pi.payroll_run_id
    JOIN employees e ON e.id = pi.employee_id
    LEFT JOIN pay_groups pg ON pg.id = pr.pay_group_id
    WHERE pi.id = ${id}::bigint
      AND (${ids}::bigint[] IS NULL OR pi.employee_id = ANY(${ids}::bigint[]))
    LIMIT 1
  `) as {
    id: string;
    employee_id: string;
    full_name: string;
    employee_number: string | null;
    daily_rate: string | null;
    period_start: string;
    period_end: string;
    pay_frequency: string;
    pay_group_name: string | null;
  }[];

  const item = itemRows[0];
  if (!item) notFound();

  const dailyLogs = (await sql`
    SELECT
      to_char(a.attendance_date, 'YYYY-MM-DD') AS attendance_date,
      COUNT(*)::int AS session_count,
      CASE WHEN COUNT(*) = 1
        THEN to_char(MIN(a.clock_in_at) AT TIME ZONE 'Asia/Jakarta', 'HH24:MI')
        ELSE NULL END AS start_time,
      CASE WHEN COUNT(*) = 1
        THEN to_char(MAX(a.clock_out_at) AT TIME ZONE 'Asia/Jakarta', 'HH24:MI')
        ELSE NULL END AS end_time,
      COALESCE(SUM(
        CASE WHEN COALESCE(a.payable_minutes, 0) > 0 THEN a.payable_minutes
             WHEN a.clock_in_at IS NOT NULL AND a.clock_out_at IS NOT NULL
             THEN GREATEST(0, ROUND(EXTRACT(EPOCH FROM (a.clock_out_at - a.clock_in_at)) / 60))::int
             ELSE 0 END
      ), 0)::int AS total_minutes
    FROM attendances a
    WHERE a.employee_id = ${item.employee_id}::bigint
      AND a.attendance_date BETWEEN ${item.period_start}::date AND ${item.period_end}::date
    GROUP BY a.attendance_date
    ORDER BY a.attendance_date ASC
  `) as {
    attendance_date: string;
    session_count: number;
    start_time: string | null;
    end_time: string | null;
    total_minutes: number;
  }[];

  const dailyRate = Number(item.daily_rate ?? 0);
  const otRate = 10000;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/payslips"
            className="mb-1 inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--primary)] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali ke List Gaji
          </Link>
          <h1 className="m-0 text-[20px] font-bold text-[var(--primary)]">
            Detail Kehadiran — {item.full_name}
          </h1>
          <p className="text-[13px] text-gray-500">
            Periode {item.period_start} s/d {item.period_end}
            {item.pay_group_name ? ` · ${item.pay_group_name}` : ""}
          </p>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white p-4">
        <table className="w-full text-left text-[12px]">
          <thead className="bg-gray-50 text-gray-600">
            <tr>
              <th className="px-3 py-2 font-semibold">Tanggal</th>
              <th className="px-3 py-2 font-semibold">Nama Pekerja</th>
              <th className="px-3 py-2 font-semibold">Mulai</th>
              <th className="px-3 py-2 font-semibold">Selesai</th>
              <th className="px-3 py-2 font-semibold text-right">Jam Bersih</th>
              <th className="px-3 py-2 font-semibold text-right">Kurang (&lt;8)</th>
              <th className="px-3 py-2 font-semibold text-right">Lembur (&gt;8)</th>
              <th className="px-3 py-2 font-semibold text-right">Upah Dasar</th>
              <th className="px-3 py-2 font-semibold text-right">Lembur</th>
              <th className="px-3 py-2 font-semibold text-right">Total Hari</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {dailyLogs.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-3 py-6 text-center text-gray-400">
                  Tidak ada catatan kehadiran pada periode ini.
                </td>
              </tr>
            ) : (
              dailyLogs.map((d) => {
                const netHours = d.total_minutes / 60;
                const shortfall = Math.max(0, 8 - netHours);
                const overtime = Math.max(0, netHours - 8);
                const shortfallRp = dailyRate > 0 ? Math.round(shortfall * (dailyRate / 8)) : 0;
                const overtimeRp = Math.round(overtime * otRate);
                const dayTotal = dailyRate - shortfallRp + overtimeRp;
                return (
                  <tr key={d.attendance_date} className="hover:bg-gray-50/60">
                    <td className="px-3 py-2 text-gray-600">
                      {d.attendance_date}
                      {d.session_count > 1 && (
                        <span className="ml-1.5 text-[10px] text-gray-400">· {d.session_count} sesi</span>
                      )}
                    </td>
                    <td className="px-3 py-2 font-medium text-gray-900">{item.full_name}</td>
                    <td className="px-3 py-2 text-gray-600">{d.start_time ?? "—"}</td>
                    <td className="px-3 py-2 text-gray-600">{d.end_time ?? "—"}</td>
                    <td className="px-3 py-2 text-right font-medium">{netHours.toFixed(2)}</td>
                    <td className="px-3 py-2 text-right text-red-600">{shortfall.toFixed(2)}</td>
                    <td className="px-3 py-2 text-right text-emerald-700">{overtime.toFixed(2)}</td>
                    <td className="px-3 py-2 text-right">{fmtRp(dailyRate)}</td>
                    <td className="px-3 py-2 text-right text-emerald-700">{fmtRp(overtimeRp)}</td>
                    <td className="px-3 py-2 text-right font-semibold text-gray-900">{fmtRp(dayTotal)}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
