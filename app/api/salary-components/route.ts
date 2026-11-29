import { NextResponse } from "next/server";
import { z } from "zod";
import { guard, zodError } from "@/lib/api/guard";
import { getDb } from "@/lib/db";
import { logAudit } from "@/lib/db/audit";
import { jsonSafe } from "@/lib/utils/serialize";

const schema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  componentType: z.string().min(1),
});

export async function GET() {
  const g = await guard("salary-components", "read");
  if (g.error) return g.error;
  const sql = getDb();
  const rows = await sql`SELECT id, code, name, component_type, is_active FROM salary_components ORDER BY name`;
  return NextResponse.json(jsonSafe({ rows }));
}

export async function POST(req: Request) {
  const g = await guard("salary-components", "create");
  if (g.error) return g.error;
  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) return zodError(parsed.error);
  const sql = getDb();
  const rows = await sql`
    INSERT INTO salary_components (code, name, component_type)
    VALUES (${parsed.data.code}, ${parsed.data.name}, ${parsed.data.componentType})
    ON CONFLICT (code) DO NOTHING
    RETURNING id, code, name, component_type
  `;
  await logAudit({ userId: g.session!.user.id, action: "create", entityType: "salary_component" });
  return NextResponse.json(jsonSafe(rows[0] ?? { ok: true }));
}

export async function PATCH(req: Request) {
  const g = await guard("salary-components", "update");
  if (g.error) return g.error;
  const body = await req.json();
  const parsed = schema.extend({ id: z.string().min(1) }).safeParse(body);
  if (!parsed.success) return zodError(parsed.error);
  const sql = getDb();
  const rows = await sql`
    UPDATE salary_components
    SET code = ${parsed.data.code}, name = ${parsed.data.name}, component_type = ${parsed.data.componentType}
    WHERE id = ${parsed.data.id}::bigint
    RETURNING id, code, name, component_type
  `;
  if (!rows[0]) return NextResponse.json({ error: "Komponen tidak ditemukan" }, { status: 404 });
  await logAudit({ userId: g.session!.user.id, action: "update", entityType: "salary_component", entityId: parsed.data.id });
  return NextResponse.json(jsonSafe(rows[0]));
}

export async function DELETE(req: Request) {
  const g = await guard("salary-components", "update");
  if (g.error) return g.error;
  const id = new URL(req.url).searchParams.get("id");
  if (!id || !/^\d+$/.test(id)) return NextResponse.json({ error: "ID tidak valid" }, { status: 400 });
  const sql = getDb();
  await sql`DELETE FROM salary_components WHERE id = ${id}::bigint`;
  await logAudit({ userId: g.session!.user.id, action: "delete", entityType: "salary_component", entityId: id });
  return NextResponse.json({ ok: true });
}
