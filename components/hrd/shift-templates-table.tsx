"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Pencil, Trash2 } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { Modal } from "@/components/hrd/modal";
import { btnPrimary, btnSecondary } from "@/components/ui/button";

export type ShiftTemplateRow = {
  id: string;
  code: string;
  name: string;
  shift_kind: string;
  start_time: string;
  end_time: string;
};

export function ShiftTemplatesTable({ data }: { data: ShiftTemplateRow[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<ShiftTemplateRow | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [shiftKind, setShiftKind] = useState<"regular" | "backup">("regular");
  const [startTime, setStartTime] = useState("08:00");
  const [endTime, setEndTime] = useState("17:00");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  function openEdit(row: ShiftTemplateRow) {
    setEditing(row);
    setCode(row.code);
    setName(row.name);
    setShiftKind(row.shift_kind === "backup" ? "backup" : "regular");
    setStartTime(String(row.start_time || "08:00").slice(0, 5));
    setEndTime(String(row.end_time || "17:00").slice(0, 5));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      const res = await fetch("/api/shift-templates", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: String(editing.id),
          code: code.trim(),
          name: name.trim(),
          shiftKind,
          startTime,
          endTime,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Gagal memperbarui template");
      toast.success("Template shift diperbarui");
      setEditing(null);
      router.refresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Gagal memperbarui template");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(row: ShiftTemplateRow) {
    if (!confirm(`Hapus template shift "${row.name}" (${row.code})?`)) return;
    setDeletingId(String(row.id));
    try {
      const res = await fetch(`/api/shift-templates?id=${encodeURIComponent(String(row.id))}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Gagal menghapus template");
      toast.success("Template shift dihapus");
      router.refresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Gagal menghapus template");
    } finally {
      setDeletingId(null);
    }
  }

  const columns: Column<ShiftTemplateRow>[] = [
    { key: "code", label: "Kode" },
    { key: "name", label: "Nama" },
    { key: "shift_kind", label: "Jenis" },
    { key: "start_time", label: "Mulai" },
    { key: "end_time", label: "Selesai" },
    {
      key: "actions",
      label: "Aksi",
      includeInExport: false,
      render: (row) => (
        <div className="flex justify-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => openEdit(row)}
            className="inline-flex items-center gap-1 rounded border border-gray-200 bg-white px-2 py-1 text-[11px] font-medium text-gray-700 hover:bg-gray-50"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </button>
          <button
            type="button"
            disabled={deletingId === String(row.id)}
            onClick={() => handleDelete(row)}
            className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
          >
            {deletingId === String(row.id) ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Trash2 className="h-3.5 w-3.5" />
            )}
            Hapus
          </button>
        </div>
      ),
    },
  ];

  return (
    <>
      <DataTable data={data} columns={columns} />

      {editing && (
        <Modal title={`Edit Template Shift — ${editing.code}`} onClose={() => setEditing(null)}>
          <form onSubmit={handleSave} className="space-y-3 text-[13px]">
            <div>
              <label className="block font-medium text-gray-700">Kode</label>
              <input
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="mt-1 w-full rounded border border-gray-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-gray-700">Nama</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded border border-gray-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-gray-700">Jenis</label>
              <select
                value={shiftKind}
                onChange={(e) => setShiftKind(e.target.value === "backup" ? "backup" : "regular")}
                className="mt-1 w-full rounded border border-gray-300 px-3 py-2"
              >
                <option value="regular">regular</option>
                <option value="backup">backup</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-gray-700">Mulai</label>
                <input
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="mt-1 w-full rounded border border-gray-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-gray-700">Selesai</label>
                <input
                  type="time"
                  required
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="mt-1 w-full rounded border border-gray-300 px-3 py-2"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className={btnSecondary} onClick={() => setEditing(null)}>
                Batal
              </button>
              <button type="submit" disabled={saving} className={btnPrimary}>
                {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                {saving ? "Menyimpan..." : "Simpan"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
