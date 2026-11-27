import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Check } from "lucide-react";
import { GET as list } from "@/app/api/cash-advances/route";
import type { CashAdvanceRepaymentRow, CashAdvanceRow } from "@/components/hrd/cash-advances-manager";
import { fromRoute } from "@/lib/api/from-route";
import { fmtRp } from "@/lib/utils/format";

export const metadata = { title: "Histori Potongan Kasbon" };

export default async function CashAdvanceHistoryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { rows, repayments = [] } = await fromRoute<{
    rows: CashAdvanceRow[];
    repayments?: CashAdvanceRepaymentRow[];
  }>(await list());

  const row = rows.find((r) => String(r.id) === String(id));
  if (!row) notFound();

  const items = repayments.filter((rep) => String(rep.cash_advance_id) === String(row.id));
  const totalSlots = Math.max(row.installment_count, items.length);
  const nextNominal = Number(row.override_installment_amount ?? row.installment_amount);
  const remainingSlots = Number(row.remaining_amount) > 0 ? Math.max(0, totalSlots - items.length) : 0;
  const paidTotal = Number(row.amount) - Number(row.remaining_amount);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Link
          href="/cash-advances"
          className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-[12px] font-medium text-gray-700 hover:bg-gray-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Kembali ke Kasbon
        </Link>
      </div>

      <div>
        <h1 className="mb-1 mt-0 text-[20px] font-bold text-[var(--primary)]">
          Histori Potongan Kasbon — {row.full_name}
        </h1>
        <p className="text-[13px] text-gray-500">
          {row.employee_number ? `${row.employee_number} · ` : ""}
          Diajukan {row.requested_at_wib} · Tenor {row.installment_count}x Gajian
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-gray-200 bg-white p-4">
          <div className="text-[12px] text-gray-500">Total Kasbon</div>
          <div className="mt-1 text-[18px] font-bold text-gray-900">{fmtRp(row.amount)}</div>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-white p-4">
          <div className="text-[12px] text-gray-500">Sudah Terbayar ({items.length}x)</div>
          <div className="mt-1 text-[18px] font-bold text-emerald-700">{fmtRp(paidTotal)}</div>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-white p-4">
          <div className="text-[12px] text-gray-500">Sisa Kasbon ({remainingSlots}x)</div>
          <div className="mt-1 text-[18px] font-bold text-amber-700">{fmtRp(row.remaining_amount)}</div>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        <table className="w-full text-left text-[13px]">
          <thead className="bg-gray-50 text-[12px] text-gray-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Cicilan Ke-</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold">Tanggal</th>
              <th className="px-4 py-3 font-semibold">Nominal</th>
              <th className="px-4 py-3 font-semibold">Sumber</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {items.map((rep, idx) => (
              <tr key={rep.id}>
                <td className="px-4 py-3 font-medium text-gray-700">{idx + 1}</td>
                <td className="px-4 py-3">
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                    <Check className="h-3 w-3" />
                    Sudah Terpotong
                  </span>
                </td>
                <td className="px-4 py-3 text-gray-600">{rep.paid_at_wib}</td>
                <td className="px-4 py-3 font-semibold text-gray-900">{fmtRp(rep.amount)}</td>
                <td className="px-4 py-3 text-gray-500">
                  {rep.payroll_item_id ? "Payroll" : "Riwayat Sebelumnya"}
                </td>
              </tr>
            ))}
            {Array.from({ length: remainingSlots }).map((_, idx) => (
              <tr key={`pending-${idx}`} className="bg-gray-50/40">
                <td className="px-4 py-3 text-gray-400">{items.length + idx + 1}</td>
                <td className="px-4 py-3">
                  <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
                    Belum Terpotong
                  </span>
                </td>
                <td className="px-4 py-3 text-gray-400">-</td>
                <td className="px-4 py-3 font-medium text-gray-500">{fmtRp(nextNominal)}</td>
                <td className="px-4 py-3 text-gray-400">Menunggu Payroll</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
