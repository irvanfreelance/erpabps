import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth/session";
import { GET as list } from "@/app/api/settings/route";
import { RuleForm } from "@/components/hrd/rule-form";
import { RulesTables } from "@/components/hrd/rules-tables";
import { fromRoute } from "@/lib/api/from-route";
import { unwrap } from "@/lib/hrd/settings";

export const metadata = { title: "Aturan" };

export default async function Page() {
  const session = await getServerSession();
  if (!session) redirect("/login");
  if (session.user.role !== "superadmin") redirect("/employees");

  const { definitions, values } = await fromRoute<{
    definitions: { id: string; key: string; label: string; default_value: unknown; is_locked: boolean }[];
    values: { id: string; key: string; scope_type: string; scope_id: string | null; value: unknown; source_ref: string; reason: string }[];
  }>(await list());
  const fmtVal = (raw: unknown) => {
    const v = unwrap(raw);
    return typeof v === "string" ? v : JSON.stringify(v);
  };
  const defRows = definitions.map((d) => ({ ...d, default_display: fmtVal(d.default_value) }));
  const valRows = values.map((v) => ({ ...v, scope_id: v.scope_id == null ? null : String(v.scope_id), value_display: fmtVal(v.value) }));

  return (
    <div>
      <h1 className="mb-3 mt-0 text-[20px] font-bold text-[var(--primary)]">Registry aturan</h1>
      <RuleForm keys={definitions.map((d) => d.key)} />
      <RulesTables definitions={defRows} values={valRows} />
    </div>
  );
}
