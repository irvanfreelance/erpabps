import { GET as list } from "@/app/api/shift-templates/route";
import { SimpleCreate } from "@/components/hrd/simple-create";
import { ShiftTemplatesTable, type ShiftTemplateRow } from "@/components/hrd/shift-templates-table";
import { fromRoute } from "@/lib/api/from-route";

export const metadata = { title: "Template shift" };

export default async function Page() {
  const { rows } = await fromRoute<{ rows: ShiftTemplateRow[] }>(
    await list(),
  );
  return (
    <div>
      <h1 className="mb-3 mt-0 text-[20px] font-bold text-[var(--primary)]">Template shift</h1>
      <SimpleCreate
        action="/api/shift-templates"
        label="Tambah template"
        fields={[
          { name: "code", label: "Kode" },
          { name: "name", label: "Nama" },
          { name: "shiftKind", label: "Jenis regular/backup" },
          { name: "startTime", label: "Mulai", type: "time" },
          { name: "endTime", label: "Selesai", type: "time" },
        ]}
      />
      <ShiftTemplatesTable data={rows} />
    </div>
  );
}
