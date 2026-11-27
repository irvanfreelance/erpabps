import { GET as list } from "@/app/api/cash-advances/route";
import { GET as listEmployees } from "@/app/api/employees/route";
import { CashAdvancesManager, type CashAdvanceRow } from "@/components/hrd/cash-advances-manager";
import { fromRoute } from "@/lib/api/from-route";
import { getServerSession } from "@/lib/auth/session";

export const metadata = { title: "Pengajuan Kasbon" };

export default async function Page() {
  const session = await getServerSession();
  const { rows, repayments = [] } = await fromRoute<{
    rows: CashAdvanceRow[];
    repayments?: { id: string; cash_advance_id: string; payroll_item_id: string | null; amount: string; paid_at_wib: string }[];
    userRole: string;
  }>(await list());
  const canScreen = session?.user.role === "superadmin";
  const employees = canScreen
    ? (await fromRoute<{ rows: { id: string; full_name: string; employee_number: string | null }[] }>(await listEmployees())).rows
    : [];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="mb-1 mt-0 text-[20px] font-bold text-[var(--primary)]">Pengajuan & Pengelolaan Kasbon</h1>
        <p className="text-[13px] text-gray-500">
          Baik atasan maupun bawahan mengajukan kasbon ke Superadmin HR. Kasbon yang disetujui akan otomatis memotong payroll bulanan dan dapat dioverride nominal potongannya saat gajian.
        </p>
      </div>

      <CashAdvancesManager
        rows={rows}
        repayments={repayments}
        userRole={session?.user.role || "subordinat"}
        canScreen={canScreen}
        employees={employees}
      />
    </div>
  );
}
