import { NextResponse } from "next/server";
import { z } from "zod";
import { guard, zodError } from "@/lib/api/guard";
import { getDb } from "@/lib/db";
import { actorUserId } from "@/lib/hrd/actor";
import { CorrectionError, saveAttendanceCorrections } from "@/lib/hrd/attendance-correction";
import { jsonSafe } from "@/lib/utils/serialize";

const wibStamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?\+07:00$/;

const bulkSchema = z.object({
  reason: z.string().trim().min(3, "Alasan koreksi minimal 3 karakter").max(500),
  rows: z
    .array(
      z.object({
        employeeId: z.string().regex(/^\d+$/, "Karyawan tidak valid"),
        attendanceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal tidak valid"),
        clockInAt: z.string().regex(wibStamp, "Jam masuk harus waktu WIB (+07:00)"),
        clockOutAt: z.string().regex(wibStamp, "Jam keluar harus waktu WIB (+07:00)").nullable().optional(),
      }),
    )
    .min(1, "Pilih minimal satu perubahan")
    .max(200, "Maksimal 200 baris sekaligus"),
});

export async function PATCH(req: Request) {
  const g = await guard("attendances.backdate", "approve");
  if (g.error) return g.error;

  const body = await req.json().catch(() => null);
  const parsed = bulkSchema.safeParse(body);
  if (!parsed.success) return zodError(parsed.error);

  for (const [index, row] of parsed.data.rows.entries()) {
    const clockIn = Date.parse(row.clockInAt);
    const clockOut = row.clockOutAt ? Date.parse(row.clockOutAt) : null;
    if (!Number.isFinite(clockIn) || (clockOut != null && !Number.isFinite(clockOut))) {
      return NextResponse.json({ error: `Baris ${index + 1}: jam tidak dapat dibaca` }, { status: 400 });
    }
    if (clockOut != null && clockOut <= clockIn) {
      return NextResponse.json(
        { error: `Baris ${index + 1}: jam keluar harus setelah jam masuk` },
        { status: 400 },
      );
    }
  }

  const sql = getDb();
  const actor = await actorUserId(sql, g.session!.user);
  if (!actor) return NextResponse.json({ error: "Pengguna pencatat tidak ditemukan" }, { status: 400 });

  try {
    const results = await saveAttendanceCorrections(
      sql,
      actor,
      parsed.data.reason.trim(),
      parsed.data.rows.map((row) => ({
        employeeId: row.employeeId,
        attendanceDate: row.attendanceDate,
        clockInAt: row.clockInAt,
        clockOutAt: row.clockOutAt ?? null,
      })),
    );
    return NextResponse.json(jsonSafe({ ok: true, results }));
  } catch (err) {
    if (err instanceof CorrectionError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("bulk attendance correction failed", err);
    return NextResponse.json({ error: "Koreksi gagal disimpan. Tidak ada baris yang diubah." }, { status: 500 });
  }
}
