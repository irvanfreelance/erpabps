import { redirect } from "next/navigation";
import { GET as listEmployees } from "@/app/api/employees/route";
import { EmployeesWorkspace } from "@/components/hrd/employees-workspace";
import { fromRoute } from "@/lib/api/from-route";
import { getServerSession } from "@/lib/auth/session";
import { getDb } from "@/lib/db";

export const metadata = { title: "Karyawan" };

export default async function Page() {
  const session = await getServerSession();
  if (session?.user.role === "subordinat" && session.user.employeeId && !session.user.impersonatedBy) {
    redirect(`/employees/${session.user.employeeId}`);
  }
  const emp = await fromRoute<{ rows: Record<string, unknown>[] }>(await listEmployees());
  // Tombol "Login As" hanya aktif jika pengguna saat ini murni sedang login sebagai superadmin (bukan saat sedang impersonate peran lain)
  const isSuperadmin = session?.user.role === "superadmin" && !session?.user.impersonatedBy;

  let salaryComponents: { code: string; name: string }[] = [];
  let enrichedRows = emp.rows;
  if (isSuperadmin) {
    const sql = getDb();
    const [compDefs, empComps] = await Promise.all([
      sql`SELECT code, name FROM salary_components ORDER BY id`,
      sql`
        SELECT DISTINCT ON (esc.employee_id, esc.salary_component_id)
               esc.employee_id::text, sc.code, sc.component_type, esc.amount::text
        FROM employee_salary_components esc
        JOIN salary_components sc ON sc.id = esc.salary_component_id
        WHERE esc.effective_until IS NULL OR esc.effective_until > CURRENT_DATE
        ORDER BY esc.employee_id, esc.salary_component_id, esc.effective_from DESC, esc.id DESC
      `,
    ]);
    salaryComponents = compDefs as { code: string; name: string }[];
    const compMap = new Map<string, { comps: Record<string, number>; bruto: number }>();
    for (const c of empComps as { employee_id: string; code: string; component_type: string; amount: string }[]) {
      const cur = compMap.get(c.employee_id) ?? { comps: {}, bruto: 0 };
      const amt = Number(c.amount || 0);
      cur.comps[`comp_${c.code}`] = amt;
      if (c.component_type !== "deduction") cur.bruto += amt;
      compMap.set(c.employee_id, cur);
    }
    enrichedRows = emp.rows.map((r) => {
      const info = compMap.get(String(r.id));
      return {
        ...r,
        ...(info?.comps ?? {}),
        total_bruto: info?.bruto ?? 0,
      };
    });
  }

  return (
    <div>
      <h1 className="mb-3 mt-0 text-[20px] font-bold text-[var(--primary)] md:text-[24px]">Karyawan ({emp.rows.length})</h1>
      <EmployeesWorkspace
        rows={enrichedRows as never[]}
        canManage={session?.user.role === "superadmin"}
        isSuperadmin={isSuperadmin}
        salaryComponents={salaryComponents}
      />
    </div>
  );
}
