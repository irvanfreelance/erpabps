"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Pencil, Trash2 } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { Modal } from "@/components/hrd/modal";
import { btnPrimary, btnSecondary } from "@/components/ui/button";

export type MasterField = {
  name: string;
  label: string;
  rowKey?: string;
  type?: string;
  options?: string[];
};

export function MasterCrudTable({
  endpoint,
  data,
  columns,
  fields,
  idKey = "id",
}: {
  endpoint: string;
  data: Record<string, unknown>[];
  columns: { key: string; label: string }[];
  fields: MasterField[];
  idKey?: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  function openEdit(row: Record<string, unknown>) {
    const init: Record<string, string> = {};
    for (const f of fields) {
      const val = row[f.rowKey ?? f.name];
      init[f.name] = val !== null && val !== undefined ? String(val) : "";
    }
    setForm(init);
    setEditing(row);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = { id: String(editing[idKey]) };
      for (const f of fields) {
        payload[f.name] = f.type === "number" ? Number(form[f.name] || 0) : form[f.name];
      }
      const res = await fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Gagal memperbarui data");
      toast.success("Data diperbarui");
      setEditing(null);
      router.refresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Gagal memperbarui data");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(row: Record<string, unknown>) {
    const id = String(row[idKey]);
    if (!confirm("Hapus data ini?")) return;
    setDeletingId(id);
    try {
      const res = await fetch(`${endpoint}?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Gagal menghapus data");
      toast.success("Data dihapus");
      router.refresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Gagal menghapus data");
    } finally {
      setDeletingId(null);
    }
  }

  const tableCols: Column<Record<string, unknown>>[] = [
    ...columns.map((c) => ({ key: c.key, label: c.label })),
    {
      key: "actions",
      label: "Aksi",
      includeInExport: false,
      render: (row) => {
        const id = String(row[idKey]);
        return (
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
              disabled={deletingId === id}
              onClick={() => handleDelete(row)}
              className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
            >
              {deletingId === id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              Hapus
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <>
      <DataTable data={data} columns={tableCols} />
      {editing && (
        <Modal title="Edit Data" onClose={() => setEditing(null)}>
          <form onSubmit={handleSave} className="space-y-3 text-[13px]">
            {fields.map((f) => (
              <div key={f.name}>
                <label className="block font-medium text-gray-700">{f.label}</label>
                {f.options ? (
                  <select
                    value={form[f.name] ?? ""}
                    onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}
                    className="mt-1 w-full rounded border border-gray-300 px-3 py-2"
                  >
                    {f.options.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type={f.type ?? "text"}
                    required
                    value={form[f.name] ?? ""}
                    onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}
                    className="mt-1 w-full rounded border border-gray-300 px-3 py-2"
                  />
                )}
              </div>
            ))}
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
