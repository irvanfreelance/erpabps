import { NextResponse } from "next/server";
import { z } from "zod";
import { guard, zodError } from "@/lib/api/guard";
import { getDb } from "@/lib/db";
import { logAudit } from "@/lib/db/audit";
import { jsonSafe } from "@/lib/utils/serialize";

const schema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  shiftKind: z.enum(["regular", "backup"]).default("regular"),
  startTime: z.string(),
  endTime: z.string(),
});

export async function GET() {
  const g = await guard("shift-templates", "read");
  if (g.error) return g.error;
  const sql = getDb();
  const rows = await sql`
    SELECT id, code, name, shift_kind, start_time, end_time, late_policy
    FROM shift_templates WHERE deleted_at IS NULL ORDER BY code
  `;
  return NextResponse.json(jsonSafe({ rows }));
}

export async function POST(req: Request) {
  const g = await guard("shift-templates", "create");
  if (g.error) return g.error;
  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) return zodError(parsed.error);
  const late = parsed.data.shiftKind === "backup" ? "none" : "inherit";
  const sql = getDb();
  const rows = await sql`
    INSERT INTO shift_templates (code, name, shift_kind, start_time, end_time, late_policy)
    VALUES (${parsed.data.code}, ${parsed.data.name}, ${parsed.data.shiftKind}, ${parsed.data.startTime}::time, ${parsed.data.endTime}::time, ${late})
    ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, updated_at = now()
    RETURNING id, code, name, shift_kind
  `;
  await logAudit({ userId: g.session!.user.id, action: "create", entityType: "shift_template", entityId: String((rows[0] as { id: string }).id) });
  return NextResponse.json(jsonSafe(rows[0]));
}

const updateSchema = schema.extend({
  id: z.string().min(1),
});

export async function PATCH(req: Request) {
  const g = await guard("shift-templates", "update");
  if (g.error) return g.error;
  const parsed = updateSchema.safeParse(await req.json());
  if (!parsed.success) return zodError(parsed.error);
  const late = parsed.data.shiftKind === "backup" ? "none" : "inherit";
  const sql = getDb();
  const rows = await sql`
    UPDATE shift_templates
    SET code = ${parsed.data.code},
        name = ${parsed.data.name},
        shift_kind = ${parsed.data.shiftKind},
        start_time = ${parsed.data.startTime}::time,
        end_time = ${parsed.data.endTime}::time,
        late_policy = ${late},
        updated_at = now()
    WHERE id = ${parsed.data.id}::bigint AND deleted_at IS NULL
    RETURNING id, code, name, shift_kind, start_time, end_time
  `;
  if (!rows[0]) return NextResponse.json({ error: "Template tidak ditemukan" }, { status: 404 });
  await logAudit({ userId: g.session!.user.id, action: "update", entityType: "shift_template", entityId: parsed.data.id });
  return NextResponse.json(jsonSafe(rows[0]));
}

export async function DELETE(req: Request) {
  const g = await guard("shift-templates", "update");
  if (g.error) return g.error;
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id || !/^\d+$/.test(id)) {
    return NextResponse.json({ error: "ID template tidak valid" }, { status: 400 });
  }
  const sql = getDb();
  const rows = await sql`
    UPDATE shift_templates
    SET deleted_at = now(), updated_at = now()
    WHERE id = ${id}::bigint AND deleted_at IS NULL
    RETURNING id
  `;
  if (!rows[0]) return NextResponse.json({ error: "Template tidak ditemukan" }, { status: 404 });
  await logAudit({ userId: g.session!.user.id, action: "delete", entityType: "shift_template", entityId: id });
  return NextResponse.json({ ok: true });
}
