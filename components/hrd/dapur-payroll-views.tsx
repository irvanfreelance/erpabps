"use client";

import { useMemo, useState } from "react";
import { DataTable, type Column } from "@/components/data-table/data-table";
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
  late_minutes?: number;
  clock_in_at: string | null;
  clock_out_at: string | null;
};

export type DapurRunItem = {
  id: string;
  employee_id: string;
  full_name: string;
  daily_rate?: string | null;
  payable_minutes?: number;
  late_minutes?: number;
  earnings_total: string;
  deduction_total: string;
  net_pay: string;
};

function fmtMinutes(minutes: number | undefined) {
  const mins = Math.max(0, Math.round(Number(minutes || 0)));
  if (mins < 60) return `${mins} mnt`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${mins} mnt (${h} jam ${m} mnt)` : `${mins} mnt (${h} jam)`;
}

export function DapurPayrollViews({
  periodStart,
  periodEnd,
  payFrequency = "weekly",
  items,
  itemDetails,
  dailyLogs,
}: {
  periodStart: string;
  periodEnd: string;
  payFrequency?: string;
  items: DapurRunItem[];
  itemDetails: DapurItemDetail[];
  dailyLogs: DapurDailyLog[];
}) {
  const isWeekly = payFrequency === "weekly";
  const [tab, setTab] = useState<"rekap" | "harian" | "slip">(isWeekly ? "rekap" : "harian");
  const [selectedEmpId, setSelectedEmpId] = useState<string>(items[0]?.employee_id ?? "");
  const [dailyEmpFilter, setDailyEmpFilter] = useState<string>("");
  const [empQuery, setEmpQuery] = useState<string>("");
  const [empOpen, setEmpOpen] = useState<boolean>(false);

  const getDetail = (itemId: string, code: string) =>
    itemDetails.find((d) => String(d.payroll_item_id) === String(itemId) && d.component_code === code);

  const selectedItem = items.find((i) => String(i.employee_id) === String(selectedEmpId)) ?? items[0];

  const groupedDaily = useMemo(() => {
    const startStr = String(periodStart).slice(0, 10);
    const endStr = String(periodEnd).slice(0, 10);
    const grouped = new Map<string, DapurDailyLog & { id: string; minutes: number; late: number; sessions: number }>();
    for (const log of dailyLogs) {
      if (log.attendance_date < startStr || log.attendance_date > endStr) continue;
      let mins = Number(log.payable_minutes ?? 0);
      if (mins <= 0 && log.clock_in_at && log.clock_out_at) {
        mins = Math.max(0, Math.round((new Date(log.clock_out_at).getTime() - new Date(log.clock_in_at).getTime()) / 60000));
      }
      const late = Number(log.late_minutes ?? 0);
      const key = `${log.employee_id}|${log.attendance_date}`;
      const current = grouped.get(key);
      if (!current) {
        grouped.set(key, { ...log, id: key, minutes: mins, late, sessions: 1 });
      } else {
        current.minutes += mins;
        current.late += late;
        current.sessions += 1;
      }
    }
    return [...grouped.values()];
  }, [dailyLogs, periodStart, periodEnd]);

  return (
    <div className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
        <div>
          <h2 className="text-[15px] font-bold text-gray-900">
            {isWeekly ? "Rincian Payroll Dapur Mingguan" : "Rincian Kehadiran & Payroll"}
          </h2>
          <p className="text-[12px] text-gray-500">
            {isWeekly
              ? "Patokan 8 jam kerja bersih/hari · Lembur >8 jam: Rp 10.000/jam · Kurang <8 jam: potongan proporsional"
              : "Rekap kehadiran harian dan rincian slip pada periode payroll ini"}
          </p>
        </div>
        <div className="flex gap-1.5 rounded-xl bg-gray-100 p-1 text-[12px] font-semibold">
          <button
            type="button"
            onClick={() => setTab("rekap")}
            className={`rounded-lg px-3 py-1.5 ${tab === "rekap" ? "bg-white text-[var(--primary)] shadow-sm" : "text-gray-600"}`}
          >
            {isWeekly ? "Rekap Dapur" : "Rekap Kehadiran"}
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

      {tab === "rekap" && isWeekly && (
        <DataTable
          data={items}
          exportFilename={`rekap_dapur_${periodStart}`}
          columns={[
            { key: "full_name", label: "Nama Pekerja", render: (it) => <span className="font-semibold text-gray-900">{it.full_name}</span> },
            {
              key: "hari_masuk",
              label: "Hari Masuk",
              numeric: true,
              render: (it) => Number(getDetail(it.id, "UPAH_HARIAN")?.quantity ?? 0),
            },
            {
              key: "tarif_hari",
              label: "Tarif / Hari",
              money: true,
              render: (it) => fmtRp(getDetail(it.id, "UPAH_HARIAN")?.unit_rate ?? it.daily_rate ?? 0),
            },
            {
              key: "upah_dasar",
              label: "Upah Dasar",
              money: true,
              render: (it) => fmtRp(getDetail(it.id, "UPAH_HARIAN")?.amount ?? 0),
            },
            {
              key: "jam_kurang",
              label: "Jam Kurang (<8)",
              numeric: true,
              render: (it) => Number(getDetail(it.id, "POT_JAM_KURANG")?.quantity ?? 0).toFixed(2),
            },
            {
              key: "pot_kurang",
              label: "Potongan Kurang",
              money: true,
              render: (it) => <span className="text-red-600">{fmtRp(Math.abs(Number(getDetail(it.id, "POT_JAM_KURANG")?.amount ?? 0)))}</span>,
            },
            {
              key: "jam_lembur",
              label: "Jam Lembur",
              numeric: true,
              render: (it) => Number(getDetail(it.id, "LEMBUR_DAPUR")?.quantity ?? 0).toFixed(2),
            },
            {
              key: "tambahan_lembur",
              label: "Tambahan Lembur",
              money: true,
              render: (it) => <span className="text-emerald-700">{fmtRp(getDetail(it.id, "LEMBUR_DAPUR")?.amount ?? 0)}</span>,
            },
            {
              key: "net_pay",
              label: "Total Upah",
              money: true,
              render: (it) => <span className="font-bold text-[var(--primary)]">{fmtRp(it.net_pay)}</span>,
            },
          ]}
        />
      )}

      {tab === "rekap" && !isWeekly && (
        <DataTable
          data={items}
          exportFilename={`rekap_kehadiran_${periodStart}`}
          columns={[
            { key: "full_name", label: "Nama Pekerja", render: (it) => <span className="font-semibold text-gray-900">{it.full_name}</span> },
            {
              key: "hari_masuk",
              label: "Hari Masuk",
              numeric: true,
              render: (it) => dailyLogs.filter((d) => String(d.employee_id) === String(it.employee_id)).length,
            },
            {
              key: "payable_minutes",
              label: "Menit Hadir",
              render: (it) => fmtMinutes(it.payable_minutes),
            },
            {
              key: "late_minutes",
              label: "Menit Telat",
              render: (it) =>
                Number(it.late_minutes ?? 0) > 0 ? (
                  <span className="font-semibold text-rose-600">{fmtMinutes(it.late_minutes)}</span>
                ) : (
                  <span className="text-gray-400">0 mnt</span>
                ),
            },
            {
              key: "earnings_total",
              label: "Penghasilan",
              money: true,
              render: (it) => <span className="font-medium text-emerald-700">{fmtRp(it.earnings_total)}</span>,
            },
            {
              key: "deduction_total",
              label: "Potongan",
              money: true,
              render: (it) => <span className="text-red-600">{fmtRp(it.deduction_total)}</span>,
            },
            {
              key: "net_pay",
              label: "Total Upah",
              money: true,
              render: (it) => <span className="font-bold text-[var(--primary)]">{fmtRp(it.net_pay)}</span>,
            },
          ]}
        />
      )}

      {tab === "harian" && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-[13px]">
            <label className="font-medium text-gray-600">Filter Pekerja:</label>
            <div className="relative w-64">
              <input
                type="text"
                className="w-full rounded-lg border border-gray-300 px-3 py-1.5 pr-7 text-[13px] focus:border-[var(--primary)] focus:outline-none"
                placeholder="Semua Pekerja (ketik untuk cari...)"
                value={empOpen ? empQuery : items.find((i) => String(i.employee_id) === String(dailyEmpFilter))?.full_name ?? ""}
                onFocus={() => {
                  setEmpOpen(true);
                  setEmpQuery("");
                }}
                onBlur={() => setTimeout(() => setEmpOpen(false), 150)}
                onChange={(e) => {
                  setEmpQuery(e.target.value);
                  setEmpOpen(true);
                }}
              />
              {dailyEmpFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setDailyEmpFilter("");
                    setEmpQuery("");
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-gray-400 hover:text-gray-600"
                  title="Reset filter"
                >
                  ✕
                </button>
              )}
              {empOpen && (
                <div className="absolute z-30 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-gray-200 bg-white py-1 shadow-lg">
                  <button
                    type="button"
                    onMouseDown={() => {
                      setDailyEmpFilter("");
                      setEmpQuery("");
                      setEmpOpen(false);
                    }}
                    className={`block w-full px-3 py-1.5 text-left text-[12px] hover:bg-gray-50 ${!dailyEmpFilter ? "font-semibold text-[var(--primary)]" : "text-gray-700"}`}
                  >
                    Semua Pekerja
                  </button>
                  {items
                    .filter((it) => it.full_name.toLowerCase().includes(empQuery.toLowerCase()))
                    .map((it) => (
                      <button
                        key={it.employee_id}
                        type="button"
                        onMouseDown={() => {
                          setDailyEmpFilter(String(it.employee_id));
                          setEmpQuery(it.full_name);
                          setEmpOpen(false);
                        }}
                        className={`block w-full px-3 py-1.5 text-left text-[12px] hover:bg-gray-50 ${String(dailyEmpFilter) === String(it.employee_id) ? "bg-emerald-50 font-semibold text-[var(--primary)]" : "text-gray-700"}`}
                      >
                        {it.full_name}
                      </button>
                    ))}
                </div>
              )}
            </div>
          </div>
          <DataTable
            data={dailyEmpFilter ? groupedDaily.filter((g) => String(g.employee_id) === String(dailyEmpFilter)) : groupedDaily}
            exportFilename={`detail_harian_${periodStart}`}
          columns={[
            {
              key: "attendance_date",
              label: "Tanggal",
              render: (log) => (
                <span>
                  {log.attendance_date}
                  {log.sessions > 1 ? ` · ${log.sessions} sesi` : ""}
                </span>
              ),
            },
            { key: "full_name", label: "Nama Pekerja", render: (log) => <span className="font-medium text-gray-900">{log.full_name}</span> },
            { key: "clock_in_wib", label: "Mulai", render: (log) => (log.sessions > 1 ? "—" : (log.clock_in_wib ?? "-")) },
            { key: "clock_out_wib", label: "Selesai", render: (log) => (log.sessions > 1 ? "—" : (log.clock_out_wib ?? "-")) },
            {
              key: "minutes",
              label: "Jam Bersih",
              numeric: true,
              render: (log) => (log.minutes / 60).toFixed(2),
            },
            ...(isWeekly
              ? [
                  {
                    key: "kurang",
                    label: "Kurang (<8)",
                    numeric: true,
                    render: (log: (typeof groupedDaily)[number]) => (
                      <span className="text-red-600">{Math.max(0, 8 - log.minutes / 60).toFixed(2)}</span>
                    ),
                  },
                  {
                    key: "lembur_jam",
                    label: "Lembur (>8)",
                    numeric: true,
                    render: (log: (typeof groupedDaily)[number]) => (
                      <span className="text-emerald-700">{Math.max(0, log.minutes / 60 - 8).toFixed(2)}</span>
                    ),
                  },
                  {
                    key: "upah_dasar",
                    label: "Upah Dasar",
                    money: true,
                    render: (log: (typeof groupedDaily)[number]) => fmtRp(Number(log.daily_rate ?? 0)),
                  },
                  {
                    key: "lembur_rp",
                    label: "Lembur",
                    money: true,
                    render: (log: (typeof groupedDaily)[number]) => (
                      <span className="text-emerald-700">{fmtRp(Math.round(Math.max(0, log.minutes / 60 - 8) * 10000))}</span>
                    ),
                  },
                  {
                    key: "total_hari",
                    label: "Total Hari",
                    money: true,
                    render: (log: (typeof groupedDaily)[number]) => {
                      const netHours = log.minutes / 60;
                      const kurang = Math.max(0, 8 - netHours);
                      const lembur = Math.max(0, netHours - 8);
                      const rate = Number(log.daily_rate ?? 0);
                      return (
                        <span className="font-semibold">
                          {fmtRp(rate - Math.round((kurang / 8) * rate) + Math.round(lembur * 10000))}
                        </span>
                      );
                    },
                  },
                ]
              : [
                  {
                    key: "menit_hadir",
                    label: "Menit Hadir",
                    render: (log: (typeof groupedDaily)[number]) => fmtMinutes(log.minutes),
                  },
                  {
                    key: "menit_telat",
                    label: "Menit Telat",
                    render: (log: (typeof groupedDaily)[number]) =>
                      log.late > 0 ? (
                        <span className="font-semibold text-rose-600">{fmtMinutes(log.late)}</span>
                      ) : (
                        <span className="text-gray-400">0 mnt</span>
                      ),
                  },
                ]),
          ]}
          />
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
            const empDetails = itemDetails.filter((d) => String(d.payroll_item_id) === String(selectedItem.id));
            if (!isWeekly) {
              return (
                <div className="max-w-lg rounded-xl border border-gray-200 p-4 text-[13px]">
                  <div className="mb-3 border-b border-gray-100 pb-2">
                    <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--primary)]">SLIP GAJI RINGKAS</div>
                    <div className="text-[16px] font-bold text-gray-900">{selectedItem.full_name}</div>
                    <div className="text-[12px] text-gray-500">
                      Periode: {String(periodStart).slice(0, 10)} s/d {String(periodEnd).slice(0, 10)}
                    </div>
                  </div>
                  <table className="w-full text-[13px]">
                    <tbody className="divide-y divide-gray-100">
                      {empDetails.map((d, idx) => {
                        const amt = Number(d.amount || 0);
                        const isNeg = amt < 0;
                        return (
                          <tr key={`${d.component_code}-${idx}`}>
                            <td className="py-2 text-gray-700">{d.component_code}</td>
                            <td className="py-2 text-right text-gray-500">{Number(d.quantity || 0)}</td>
                            <td className={`py-2 text-right font-semibold ${isNeg ? "text-red-600" : "text-emerald-700"}`}>
                              {isNeg ? `-${fmtRp(Math.abs(amt))}` : fmtRp(amt)}
                            </td>
                          </tr>
                        );
                      })}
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
            }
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
