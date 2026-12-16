import { NextResponse } from "next/server";
import { z } from "zod";
import { guard, zodError } from "@/lib/api/guard";
import { getDb } from "@/lib/db";
import { logAudit } from "@/lib/db/audit";
import { actorUserId } from "@/lib/hrd/actor";
import { jsonSafe } from "@/lib/utils/serialize";

const schema = z.object({
  key: z.string(),
  scopeType: z.enum(["org", "pay_group", "location", "position", "employee"]),
  scopeId: z.string().nullable().optional(),
  value: z.unknown(),
  effectiveFrom: z.string(),
  sourceRef: z.string().min(1),
  reason: z.string().min(3),
});

export async function GET() {
  const g = await guard("settings.rules", "read");
  if (g.error) return g.error;
  const sql = getDb();
  const defs = await sql`SELECT id, key, category, label, value_type, default_value, allowed_scopes, is_locked FROM setting_definitions ORDER BY key`;
  const values = await sql`
    SELECT v.id, d.key, v.scope_type, v.scope_id, v.value, v.effective_from, v.effective_to, v.status, v.source_ref, v.reason
    FROM setting_values v
    JOIN setting_definitions d ON d.id = v.definition_id
    WHERE v.status = 'active'
    ORDER BY d.key, v.effective_from DESC
  `;
  return NextResponse.json(jsonSafe({ definitions: defs, values }));
}

export async function POST(req: Request) {
  const g = await guard("settings.rules", "update");
  if (g.error) return g.error;
  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) return zodError(parsed.error);
  const sql = getDb();
  const actor = await actorUserId(sql, g.session!.user);
  if (!actor) return NextResponse.json({ error: "Superadmin belum di-seed" }, { status: 400 });
  const def = await sql`SELECT id, is_locked FROM setting_definitions WHERE key = ${parsed.data.key}`;
  if (!def[0]) return NextResponse.json({ error: "Kunci tidak dikenal" }, { status: 404 });
  if ((def[0] as { is_locked: boolean }).is_locked) {
    return NextResponse.json({ error: "Kunci terkunci" }, { status: 400 });
  }
  const payload = JSON.stringify({ v: parsed.data.value });
  const scopeIdVal = parsed.data.scopeId ? parsed.data.scopeId : null;
  const definitionId = (def[0] as { id: string }).id;
  // Aturan baru menggantikan aturan aktif di scope yang sama mulai tanggal efektifnya:
  // baris lama ditutup (effective_to), tidak dihapus, supaya riwayat tetap ada
  // dan constraint ex_no_overlap tidak menolak penyimpanan.
  let closed: Record<string, unknown>[] = [];
  let rows: Record<string, unknown>[];
  try {
    // Satu transaksi: kalau insert gagal, penutupan baris lama ikut batal.
    const [closedRows, inserted] = await sql.transaction([
      sql`
        UPDATE setting_values
        SET effective_to = ${parsed.data.effectiveFrom}::date
        WHERE definition_id = ${definitionId}::bigint
          AND scope_type = ${parsed.data.scopeType}
          AND COALESCE(scope_id, 0) = COALESCE(${scopeIdVal}::bigint, 0)
          AND status = 'active'
          AND effective_from < ${parsed.data.effectiveFrom}::date
          AND (effective_to IS NULL OR effective_to > ${parsed.data.effectiveFrom}::date)
        RETURNING id, effective_from, effective_to
      `,
      sql`
        INSERT INTO setting_values (
          definition_id, scope_type, scope_id, value, effective_from, status, source_ref, reason, created_by
        ) VALUES (
          ${definitionId}::bigint, ${parsed.data.scopeType}, ${scopeIdVal}::bigint,
          ${payload}::jsonb, ${parsed.data.effectiveFrom}::date, 'active', ${parsed.data.sourceRef}, ${parsed.data.reason},
          ${actor}::bigint
        )
        RETURNING id
      `,
    ]);
    closed = closedRows as Record<string, unknown>[];
    rows = inserted as Record<string, unknown>[];
  } catch (err: unknown) {
    const pgErr = err as { code?: string; message?: string };
    if (pgErr?.code === "23505" || pgErr?.code === "23P01") {
      return NextResponse.json(
        { error: "Aturan untuk scope dan tanggal efektif tersebut sudah ada (pakai tanggal efektif lain)" },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: pgErr?.message ?? "Gagal menyimpan aturan" },
      { status: 400 },
    );
  }
  await sql`
    INSERT INTO setting_audit_logs (definition_key, action, scope_type, scope_id, new_value, source_ref, reason, actor_id)
    VALUES (
      ${parsed.data.key}, 'create', ${parsed.data.scopeType}, ${scopeIdVal}::bigint,
      ${payload}::jsonb, ${parsed.data.sourceRef}, ${parsed.data.reason}, ${actor}::bigint
    )
  `;
  await logAudit({
    userId: g.session!.user.id,
    action: "update",
    entityType: "setting_value",
    entityId: String((rows[0] as { id: string }).id),
    valueBefore: closed.length ? { closed } : null,
    valueAfter: { key: parsed.data.key, scopeType: parsed.data.scopeType, scopeId: scopeIdVal, value: parsed.data.value, effectiveFrom: parsed.data.effectiveFrom },
  });
  return NextResponse.json(jsonSafe(rows[0]));
}
