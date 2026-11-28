"use client";

import { useState } from "react";
import { fmtRp } from "@/lib/utils/format";

export type DapurItemDetail = {
  payroll_item_id: string;
  component_code: string;
  quantity: string;
  unit_rate: string;
  amount: string;
};

export type DapurDailyLog = {
  attendance_date: string;
  employee_id: string;
  full_name: string;
  daily_rate: string | null;
  clock_in_wib: string | null;
  clock_out_wib: string | null;
  payable_minutes: number;
  clock_in_at: string | null;
  clock_out_at: string | null;
};

export type DapurRunItem = {
  id: string;
  employee_id: string;
  full_name: string;
  daily_rate?: string | null;
  earnings_total: string;
  deduction_total: string;
  net_pay: string;
};

export function DapurPayrollViews({
  periodStart,
  periodEnd,
  items,
  itemDetails,
  dailyLogs,
}: {
  periodStart: string;
  periodEnd: string;
  items: DapurRunItem[];
  itemDetails: DapurItemDetail[];
  dailyLogs: DapurDailyLog[];
}) {
  const [tab, setTab] = useState<"rekap" | "harian" | "slip">("rekap");
  const [selectedEmpId, setSelectedEmpId] = useState<string>(items[0]?.employee_id ?? "");

  const getDetail = (itemId: string, code: string) =>
    itemDetails.find((d) => String(d.payroll_item_id) === String(itemId) && d.component_code === code);

  const selectedItem = items.find((i) => String(i.employee_id) === String(selectedEmpId)) ?? items[0];

  return (
    <div className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
        <div>
          <h2 className="text-[15px] font-bold text-gray-900">Rincian Payroll Dapur Mingguan</h2>
          <p className="text-[12px] text-gray-500">
            Patokan 8 jam kerja bersih/hari · Lembur &gt;8 jam: Rp 10.000/jam · Kurang &lt;8 jam: potongan proporsional
          </p>
        </div>
        <div className="flex gap-1.5 rounded-xl bg-gray-100 p-1 text-[12px] font-semibold">
          <button
            type="button"
            onClick={() => setTab("rekap")}
            className={`rounded-lg px-3 py-1.5 ${tab === "rekap" ? "bg-white text-[var(--primary)] shadow-sm" : "text-gray-600"}`}
          >
            Rekap Dapur
          </button>
          <button
            type="button"
            onClick={() => setTab("harian")}
            className={`rounded-lg px-3 py-1.5 ${tab === "harian" ? "bg-white text-[var(--primary)] shadow-sm" : "text-gray-600"}`}
          >
            Detail Harian
          </button>
          <button
            type="button"
            onClick={() => setTab("slip")}
            className={`rounded-lg px-3 py-1.5 ${tab === "slip" ? "bg-white text-[var(--primary)] shadow-sm" : "text-gray-600"}`}
          >
            Slip Gaji Ringkas
          </button>
        </div>
      </div>

      {tab === "rekap" && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12px]">
            <thead className="bg-gray-50 text-gray-600">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Nama Pekerja</th>
                <th className="px-3 py-2.5 font-semibold text-right">Hari Masuk</th>
                <th className="px-3 py-2.5 font-semibold text-right">Tarif / Hari</th>
                <th className="px-3 py-2.5 font-semibold text-right">Upah Dasar</th>
                <th className="px-3 py-2.5 font-semibold text-right">Jam Kurang (&lt;8)</th>
                <th className="px-3 py-2.5 font-semibold text-right">Potongan Kurang</th>
                <th className="px-3 py-2.5 font-semibold text-right">Jam Lembur</th>
                <th className="px-3 py-2.5 font-semibold text-right">Tambahan Lembur</th>
                <th className="px-3 py-2.5 font-semibold text-right">Total Upah</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {items.map((it) => {
                const base = getDetail(it.id, "UPAH_HARIAN");
                const kurang = getDetail(it.id, "POT_JAM_KURANG");
                const lembur = getDetail(it.id, "LEMBUR_DAPUR");
                return (
                  <tr key={it.id} className="hover:bg-gray-50/60">
                    <td className="px-3 py-2.5 font-semibold text-gray-900">{it.full_name}</td>
                    <td className="px-3 py-2.5 text-right">{Number(base?.quantity ?? 0)}</td>
                    <td className="px-3 py-2.5 text-right">{fmtRp(base?.unit_rate ?? it.daily_rate ?? 0)}</td>
                    <td className="px-3 py-2.5 text-right font-medium">{fmtRp(base?.amount ?? 0)}</td>
                    <td className="px-3 py-2.5 text-right">{Number(kurang?.quantity ?? 0).toFixed(2)}</td>
                    <td className="px-3 py-2.5 text-right text-red-600">
                      {fmtRp(Math.abs(Number(kurang?.amount ?? 0)))}
                    </td>
                    <td className="px-3 py-2.5 text-right">{Number(lembur?.quantity ?? 0).toFixed(2)}</td>
                    <td className="px-3 py-2.5 text-right text-emerald-700">{fmtRp(lembur?.amount ?? 0)}</td>
                    <td className="px-3 py-2.5 text-right font-bold text-[var(--primary)]">{fmtRp(it.net_pay)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === "harian" && (
        <div className="overflow-x-auto">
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
              {(() => {
                const grouped = new Map<string, DapurDailyLog & { minutes: number; sessions: number }>();
                for (const log of dailyLogs) {
                  let mins = Number(log.payable_minutes ?? 0);
                  if (mins <= 0 && log.clock_in_at && log.clock_out_at) {
                    mins = Math.max(0, Math.round((new Date(log.clock_out_at).getTime() - new Date(log.clock_in_at).getTime()) / 60000));
                  }
                  const key = `${log.employee_id}|${log.attendance_date}`;
                  const current = grouped.get(key);
                  if (!current) {
                    grouped.set(key, { ...log, minutes: mins, sessions: 1 });
                  } else {
                    current.minutes += mins;
                    current.sessions += 1;
                  }
                }
                return [...grouped.values()];
              })().map((log) => {
                const mins = log.minutes;
                const netHours = mins / 60;
                const kurang = Math.max(0, 8 - netHours);
                const lembur = Math.max(0, netHours - 8);
                const rate = Number(log.daily_rate ?? 0);
                const otPay = Math.round(lembur * 10000);
                const kurangDed = Math.round((kurang / 8) * rate);
                const totalDay = rate - kurangDed + otPay;
                return (
                  <tr key={`${log.employee_id}-${log.attendance_date}`} className="hover:bg-gray-50/60">
                    <td className="px-3 py-2 text-gray-600">
                      {log.attendance_date}
                      {log.sessions > 1 ? ` · ${log.sessions} sesi` : ""}
                    </td>
                    <td className="px-3 py-2 font-medium text-gray-900">{log.full_name}</td>
                    <td className="px-3 py-2 text-gray-600">{log.sessions > 1 ? "—" : (log.clock_in_wib ?? "-")}</td>
                    <td className="px-3 py-2 text-gray-600">{log.sessions > 1 ? "—" : (log.clock_out_wib ?? "-")}</td>
                    <td className="px-3 py-2 text-right">{netHours.toFixed(2)}</td>
                    <td className="px-3 py-2 text-right text-red-600">{kurang.toFixed(2)}</td>
                    <td className="px-3 py-2 text-right text-emerald-700">{lembur.toFixed(2)}</td>
                    <td className="px-3 py-2 text-right">{fmtRp(rate)}</td>
                    <td className="px-3 py-2 text-right text-emerald-700">{fmtRp(otPay)}</td>
                    <td className="px-3 py-2 text-right font-semibold">{fmtRp(totalDay)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === "slip" && selectedItem && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <label className="text-[12px] font-semibold text-gray-600">Pilih Pekerja:</label>
            <select
              className="rounded-xl border border-gray-300 bg-white px-3 py-1.5 text-[13px]"
              value={selectedItem.employee_id}
              onChange={(e) => setSelectedEmpId(e.target.value)}
            >
              {items.map((it) => (
                <option key={it.employee_id} value={it.employee_id}>
                  {it.full_name}
                </option>
              ))}
            </select>
          </div>
          {(() => {
            const base = getDetail(selectedItem.id, "UPAH_HARIAN");
            const kurang = getDetail(selectedItem.id, "POT_JAM_KURANG");
            const lembur = getDetail(selectedItem.id, "LEMBUR_DAPUR");
            return (
              <div className="max-w-lg rounded-xl border border-gray-200 p-4 text-[13px]">
                <div className="mb-3 border-b border-gray-100 pb-2">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">DAPUR PUSAT</div>
                  <div className="text-[16px] font-bold text-gray-900">{selectedItem.full_name}</div>
                  <div className="text-[12px] text-gray-500">
                    Periode: {String(periodStart).slice(0, 10)} s/d {String(periodEnd).slice(0, 10)} · Gaji/Hari:{" "}
                    {fmtRp(base?.unit_rate ?? selectedItem.daily_rate ?? 0)}
                  </div>
                </div>
                <table className="w-full text-[13px]">
                  <tbody className="divide-y divide-gray-100">
                    <tr>
                      <td className="py-2 text-gray-600">Total Hari Masuk</td>
                      <td className="py-2 text-right text-gray-500">{Number(base?.quantity ?? 0)} hari</td>
                      <td className="py-2 text-right font-semibold">{fmtRp(base?.amount ?? 0)}</td>
                    </tr>
                    <tr>
                      <td className="py-2 text-gray-600">Total Lembur (Rp 10.000/jam)</td>
                      <td className="py-2 text-right text-gray-500">{Number(lembur?.quantity ?? 0).toFixed(2)} jam</td>
                      <td className="py-2 text-right font-semibold text-emerald-700">{fmtRp(lembur?.amount ?? 0)}</td>
                    </tr>
                    <tr>
                      <td className="py-2 text-gray-600">Total Telat (kurang 8 jam)</td>
                      <td className="py-2 text-right text-gray-500">{Number(kurang?.quantity ?? 0).toFixed(2)} jam</td>
                      <td className="py-2 text-right font-semibold text-red-600">
                        -{fmtRp(Math.abs(Number(kurang?.amount ?? 0)))}
                      </td>
                    </tr>
                    <tr className="bg-gray-50">
                      <td className="py-2.5 font-bold text-gray-900" colSpan={2}>TOTAL GAJI DITERIMA</td>
                      <td className="py-2.5 text-right text-[15px] font-bold text-[var(--primary)]">
                        {fmtRp(selectedItem.net_pay)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}
