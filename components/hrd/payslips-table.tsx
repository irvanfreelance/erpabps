"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Calendar, Download, Filter, Loader2, Eye, RotateCcw } from "lucide-react";
import { exportPayslipPdf, PayslipItem, PayslipDetail } from "@/lib/utils/export-payslip-pdf";
import { toast } from "sonner";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { componentQtyLabel } from "@/lib/hrd/component-qty";
import { Modal } from "@/components/hrd/modal";
import { btnPrimary, btnSecondary } from "@/components/ui/button";

function fmtMinutes(minutes: number) {
  const mins = Math.max(0, Math.round(Number(minutes || 0)));
  if (mins < 60) return `${mins} mnt`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${mins} mnt (${h} jam ${m} mnt)` : `${mins} mnt (${h} jam)`;
}

export function PayslipsTable({ rows }: { rows: PayslipItem[] }) {
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [selectedSlip, setSelectedSlip] = useState<{ item: PayslipItem; details: PayslipDetail[] } | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [filterPayGroup, setFilterPayGroup] = useState("");
  const [filterPosition, setFilterPosition] = useState("");
  const [filterStartDate, setFilterStartDate] = useState("");
  const [filterEndDate, setFilterEndDate] = useState("");
  const [filterLate, setFilterLate] = useState("");

  const payGroupOptions = useMemo(
    () => Array.from(new Set(rows.map((r) => r.pay_group_name).filter((v): v is string => Boolean(v)))).sort(),
    [rows],
  );
  const positionOptions = useMemo(
    () => Array.from(new Set(rows.map((r) => r.position_name).filter((v): v is string => Boolean(v)))).sort(),
    [rows],
  );

  const filteredRows = useMemo(() => {
    return rows.filter((row) => {
      if (filterPayGroup && row.pay_group_name !== filterPayGroup) return false;
      if (filterPosition && row.position_name !== filterPosition) return false;
      const startIso = String(row.period_start).slice(0, 10);
      const endIso = String(row.period_end).slice(0, 10);
      if (filterStartDate && endIso < filterStartDate) return false;
      if (filterEndDate && startIso > filterEndDate) return false;
      if (filterLate === "late" && Number(row.late_minutes || 0) <= 0) return false;
      if (filterLate === "on_time" && Number(row.late_minutes || 0) > 0) return false;
      return true;
    });
  }, [rows, filterPayGroup, filterPosition, filterStartDate, filterEndDate, filterLate]);

  const activeFilterCount = [filterPayGroup, filterPosition, filterStartDate, filterEndDate, filterLate].filter(Boolean).length;

  const resetFilters = () => {
    setFilterPayGroup("");
    setFilterPosition("");
    setFilterStartDate("");
    setFilterEndDate("");
    setFilterLate("");
  };

  async function handleDownloadPdf(item: PayslipItem) {
    try {
      setLoadingId(item.id);
      const res = await fetch(`/api/payroll-items/${item.id}`);
      if (!res.ok) throw new Error("Gagal mengambil rincian slip gaji");
      const data = await res.json();
      exportPayslipPdf(data.item, data.details, data.org?.nama, data.org?.tagline);
      toast.success("Slip gaji berhasil diunduh");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Terjadi kesalahan saat mengunduh PDF");
    } finally {
      setLoadingId(null);
    }
  }

  async function handleViewDetail(item: PayslipItem) {
    try {
      setLoadingId(item.id);
      const res = await fetch(`/api/payroll-items/${item.id}`);
      if (!res.ok) throw new Error("Gagal mengambil rincian slip gaji");
      const data = await res.json();
      setSelectedSlip({ item: data.item, details: data.details });
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Terjadi kesalahan saat membuka detail");
    } finally {
      setLoadingId(null);
    }
  }

  const formatRupiah = (val: string | number) =>
    `Rp ${Number(val).toLocaleString("id-ID")}`;

  const fmtDate = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
    return d.toLocaleDateString("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  };

  const columns: Column<PayslipItem>[] = [
    {
      key: "full_name",
      label: "Karyawan",
      hideable: false,
      render: (row) => (
        <div>
          <div className="font-medium text-gray-900">{row.full_name}</div>
          <div className="text-[11px] text-gray-500">{row.employee_number || "-"}</div>
        </div>
      ),
    },
    {
      key: "position_name",
      label: "Jabatan / Kelompok",
      render: (row) => (
        <div>
          <div>{row.position_name || "-"}</div>
          <div className="text-[11px] text-gray-400">{row.pay_group_name || "-"}</div>
        </div>
      ),
    },
    {
      key: "period_start",
      label: "Periode Gaji",
      render: (row) => `${fmtDate(row.period_start)} s/d ${fmtDate(row.period_end)}`,
    },
    {
      key: "payable_minutes",
      label: "Menit Hadir",
      numeric: true,
      render: (row) => fmtMinutes(row.payable_minutes),
    },
    {
      key: "late_minutes",
      label: "Telat",
      numeric: true,
      render: (row) =>
        row.late_minutes > 0 ? (
          <span className="font-semibold text-rose-600">{fmtMinutes(row.late_minutes)}</span>
        ) : (
          <span className="text-gray-400">0 mnt</span>
        ),
    },
    {
      key: "earnings_total",
      label: "Penghasilan",
      money: true,
      render: (row) => <span className="text-emerald-600">{formatRupiah(row.earnings_total)}</span>,
    },
    {
      key: "deduction_total",
      label: "Potongan",
      money: true,
      render: (row) => <span className="text-rose-600">{formatRupiah(row.deduction_total)}</span>,
    },
    {
      key: "net_pay",
      label: "Gaji Bersih",
      money: true,
      render: (row) => <span className="font-bold text-[var(--primary)]">{formatRupiah(row.net_pay)}</span>,
    },
    {
      key: "actions",
      label: "Aksi",
      includeInExport: false,
      render: (row) => (
        <div className="flex justify-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            disabled={loadingId === row.id}
            onClick={() => handleViewDetail(row)}
            className="inline-flex items-center gap-1 rounded border border-gray-200 bg-white px-2 py-1 text-[11px] font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            title="Lihat Rincian"
          >
            <Eye className="h-3.5 w-3.5" />
            Detail
          </button>
          <Link
            href={`/payslips/${row.id}/attendance`}
            className="inline-flex items-center gap-1 rounded border border-gray-200 bg-white px-2 py-1 text-[11px] font-medium text-gray-700 hover:bg-gray-50"
            title="Lihat Detail Kehadiran Harian"
          >
            <Calendar className="h-3.5 w-3.5" />
            Kehadiran
          </Link>
          <button
            type="button"
            disabled={loadingId === row.id}
            onClick={() => handleDownloadPdf(row)}
            className="inline-flex items-center gap-1 rounded bg-[var(--primary)] px-2 py-1 text-[11px] font-medium text-white hover:opacity-90 disabled:opacity-50"
            title="Unduh Slip PDF"
          >
            {loadingId === row.id ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            PDF
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className={`${btnSecondary} inline-flex items-center gap-2 text-[13px]`}
        >
          <Filter className="h-4 w-4" />
          Filter Lanjutan
          {activeFilterCount > 0 && (
            <span className="rounded-full bg-[var(--primary)] px-1.5 py-0.5 text-[11px] font-semibold text-white">
              {activeFilterCount}
            </span>
          )}
        </button>
        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-gray-600 hover:text-gray-900"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Filter
          </button>
        )}
      </div>

      {showAdvanced && (
        <div className="grid gap-3 rounded-xl border border-gray-200 bg-gray-50/70 p-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-gray-600">Kelompok Gaji</label>
            <select
              value={filterPayGroup}
              onChange={(e) => setFilterPayGroup(e.target.value)}
              className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-[13px] focus:border-[var(--primary)] focus:outline-none"
            >
              <option value="">Semua Kelompok</option>
              {payGroupOptions.map((pg) => (
                <option key={pg} value={pg}>
                  {pg}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-gray-600">Jabatan</label>
            <select
              value={filterPosition}
              onChange={(e) => setFilterPosition(e.target.value)}
              className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-[13px] focus:border-[var(--primary)] focus:outline-none"
            >
              <option value="">Semua Jabatan</option>
              {positionOptions.map((pos) => (
                <option key={pos} value={pos}>
                  {pos}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-gray-600">Periode Mulai (&gt;=)</label>
            <input
              type="date"
              value={filterStartDate}
              onChange={(e) => setFilterStartDate(e.target.value)}
              className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-[13px] focus:border-[var(--primary)] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-gray-600">Periode Selesai (&lt;=)</label>
            <input
              type="date"
              value={filterEndDate}
              onChange={(e) => setFilterEndDate(e.target.value)}
              className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-[13px] focus:border-[var(--primary)] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-gray-600">Status Telat</label>
            <select
              value={filterLate}
              onChange={(e) => setFilterLate(e.target.value)}
              className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-[13px] focus:border-[var(--primary)] focus:outline-none"
            >
              <option value="">Semua</option>
              <option value="late">Ada Telat (&gt; 0 mnt)</option>
              <option value="on_time">Tanpa Telat (0 mnt)</option>
            </select>
          </div>
        </div>
      )}

      <DataTable data={filteredRows} columns={columns} exportFilename="slip-gaji" />
      {selectedSlip && (
        <Modal
          title={`Rincian Slip Gaji — ${selectedSlip.item.full_name}`}
          onClose={() => setSelectedSlip(null)}
        >
          <div className="space-y-4 text-[13px]">
            <div className="grid grid-cols-2 gap-2 rounded bg-gray-50 p-3 text-[12px]">
              <div>
                <span className="text-gray-500">Periode:</span>{" "}
                <strong className="text-gray-800">
                  {selectedSlip.item.period_start} s/d {selectedSlip.item.period_end}
                </strong>
              </div>
              <div>
                <span className="text-gray-500">Kelompok:</span>{" "}
                <strong className="text-gray-800">{selectedSlip.item.pay_group_name}</strong>
              </div>
              <div>
                <span className="text-gray-500">Jabatan:</span>{" "}
                <strong className="text-gray-800">{selectedSlip.item.position_name}</strong>
              </div>
              <div>
                <span className="text-gray-500">Total Jam/Menit Hadir:</span>{" "}
                <strong className="text-gray-800">{selectedSlip.item.payable_minutes} Menit</strong>
              </div>
            </div>

            <div>
              <h4 className="mb-1 text-[12px] font-bold uppercase tracking-wider text-gray-500">
                Komponen Rincian Gaji
              </h4>
              <table className="w-full text-left text-[12px]">
                <thead className="border-b bg-gray-100 text-gray-600">
                  <tr>
                    <th className="p-1.5">Komponen</th>
                    <th className="p-1.5">Qty / Ket</th>
                    <th className="p-1.5 text-right">Nominal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {selectedSlip.details.map((d) => (
                    <tr key={d.id}>
                      <td className="p-1.5 font-medium text-gray-800">
                        {d.component_code}
                        {d.source_ref === "manual_override" && (
                          <span className="ml-1 rounded bg-amber-100 px-1 py-0.5 text-[10px] text-amber-800">
                            Override
                          </span>
                        )}
                      </td>
                      <td className="p-1.5 text-gray-500">
                        {componentQtyLabel(d.component_code, d.quantity, d.unit_rate) ?? "-"}
                      </td>
                      <td
                        className={`p-1.5 text-right font-medium ${
                          Number(d.amount) >= 0 ? "text-emerald-600" : "text-rose-600"
                        }`}
                      >
                        {formatRupiah(d.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="border-t pt-3">
              <div className="flex justify-between text-[12px]">
                <span className="text-gray-600">Total Penghasilan:</span>
                <span className="font-semibold text-emerald-600">
                  {formatRupiah(selectedSlip.item.earnings_total)}
                </span>
              </div>
              <div className="flex justify-between text-[12px]">
                <span className="text-gray-600">Total Potongan:</span>
                <span className="font-semibold text-rose-600">
                  - {formatRupiah(selectedSlip.item.deduction_total)}
                </span>
              </div>
              <div className="mt-2 flex justify-between border-t pt-2 text-[14px] font-bold text-[var(--primary)]">
                <span>Gaji Bersih (Netto):</span>
                <span>{formatRupiah(selectedSlip.item.net_pay)}</span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                className={btnSecondary}
                onClick={() => setSelectedSlip(null)}
              >
                Tutup
              </button>
              <button
                type="button"
                className={btnPrimary}
                onClick={() => {
                  handleDownloadPdf(selectedSlip.item);
                }}
              >
                <Download className="mr-1.5 h-4 w-4" />
                Cetak Slip PDF
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
