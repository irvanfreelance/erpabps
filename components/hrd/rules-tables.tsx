"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Pencil } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { Modal } from "@/components/hrd/modal";
import { btnPrimary, btnSecondary } from "@/components/ui/button";

export type RuleDefRow = {
  id: string;
  key: string;
  label: string;
  default_display: string;
  is_locked: boolean;
};

export type RuleValRow = {
  id: string;
  key: string;
  value_display: string;
  scope_type: string;
  scope_id?: string | null;
  source_ref: string;
  reason: string;
};

export function RulesTables({
  definitions,
  values,
}: {
  definitions: RuleDefRow[];
  values: RuleValRow[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<{
    key: string;
    label?: string;
    scopeType: string;
    scopeId?: string | null;
    value: string;
    reason: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      const raw = editing.value.trim();
      const parsedVal: unknown = raw === "null" ? null : raw === "true" ? true : raw === "false" ? false : /^-?\d+(\.\d+)?$/.test(raw) ? Number(raw) : raw;
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: editing.key,
          scopeType: editing.scopeType,
          scopeId: editing.scopeType === "org" ? null : editing.scopeId ?? null,
          // API membungkus nilai menjadi {"v": ...}; jangan dibungkus dua kali di sini.
          value: parsedVal,
          effectiveFrom: new Date().toISOString().slice(0, 10),
          sourceRef: "settings_ui",
          reason: editing.reason.trim() || "diubah melalui registry aturan",
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan aturan");
      toast.success(`Aturan ${editing.key} berhasil disimpan`);
      setEditing(null);
      router.refresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Gagal menyimpan aturan");
    } finally {
      setSaving(false);
    }
  }

  const defCols: Column<RuleDefRow>[] = [
    { key: "key", label: "Kunci" },
    { key: "label", label: "Label" },
    { key: "default_display", label: "Nilai Default" },
    { key: "is_locked", label: "Terkunci" },
    {
      key: "actions",
      label: "Aksi",
      includeInExport: false,
      render: (r) => (
        <button
          type="button"
          disabled={r.is_locked}
          onClick={() =>
            setEditing({
              key: r.key,
              label: r.label,
              scopeType: "org",
              value: r.default_display === "null" ? "" : r.default_display,
              reason: "",
            })
          }
          className="inline-flex items-center gap-1 rounded border border-gray-200 bg-white px-2 py-1 text-[11px] font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40"
        >
          <Pencil className="h-3.5 w-3.5" />
          Ubah
        </button>
      ),
    },
  ];

  const valCols: Column<RuleValRow>[] = [
    { key: "key", label: "Kunci" },
    { key: "value_display", label: "Nilai" },
    { key: "scope_type", label: "Scope" },
    { key: "source_ref", label: "Sumber" },
    { key: "reason", label: "Alasan" },
    {
      key: "actions",
      label: "Aksi",
      includeInExport: false,
      render: (r) => (
        <button
          type="button"
          onClick={() =>
            setEditing({
              key: r.key,
              scopeType: r.scope_type || "org",
              scopeId: r.scope_id ?? null,
              value: r.value_display === "null" ? "" : r.value_display,
              reason: r.reason || "",
            })
          }
          className="inline-flex items-center gap-1 rounded border border-gray-200 bg-white px-2 py-1 text-[11px] font-medium text-gray-700 hover:bg-gray-50"
        >
          <Pencil className="h-3.5 w-3.5" />
          Ubah
        </button>
      ),
    },
  ];

  return (
    <>
      <h2 className="mt-6 text-[16px] font-bold">Definisi</h2>
      <DataTable data={definitions} columns={defCols} />

      <h2 className="mt-6 text-[16px] font-bold">Nilai aktif</h2>
      <DataTable data={values} columns={valCols} />

      {editing && (
        <Modal title={`Ubah Aturan — ${editing.key}`} onClose={() => setEditing(null)}>
          <form onSubmit={handleSave} className="space-y-3 text-[13px]">
            {editing.label && <p className="text-[12px] text-gray-500">{editing.label}</p>}
            <div>
              <label className="block font-medium text-gray-700">Scope</label>
              <select
                value={editing.scopeType}
                onChange={(e) => setEditing({ ...editing, scopeType: e.target.value })}
                className="mt-1 w-full rounded border border-gray-300 px-3 py-2"
              >
                <option value="org">org (Seluruh Lembaga)</option>
                <option value="pay_group">pay_group (Kelompok Gaji)</option>
                <option value="position">position (Jabatan)</option>
                <option value="employee">employee (Karyawan)</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-gray-700">Nilai Baru</label>
              <input
                required
                value={editing.value}
                onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                placeholder="Contoh: 25000 atau 10000"
                className="mt-1 w-full rounded border border-gray-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-gray-700">Alasan Perubahan</label>
              <input
                required
                value={editing.reason}
                onChange={(e) => setEditing({ ...editing, reason: e.target.value })}
                placeholder="Contoh: Penyesuaian tarif lembur"
                className="mt-1 w-full rounded border border-gray-300 px-3 py-2"
              />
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
