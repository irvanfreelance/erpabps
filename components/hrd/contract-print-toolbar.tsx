"use client";

import { Printer } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

const FIELDS: { key: string; label: string; placeholder?: string; def?: string; width?: string }[] = [
  { key: "nomor", label: "No. surat", placeholder: "otomatis" },
  { key: "signer", label: "Penandatangan (Pihak 1)", placeholder: "Nama HR / pemilik" },
  { key: "signerTitle", label: "Jabatan", def: "Human Resources" },
  { key: "city", label: "Kota", def: "Cimahi" },
  { key: "birthPlace", label: "Tempat lahir karyawan", placeholder: "mis. Bandung" },
  { key: "hari", label: "Hari kerja", placeholder: "mis. Senin - Sabtu" },
  { key: "jam", label: "Jam kerja", placeholder: "mis. 07.00 - 15.00" },
];

/** Toolbar cetak: lengkapi isian surat, terapkan, lalu cetak / simpan PDF dari browser. */
export function PrintToolbar() {
  const router = useRouter();
  const sp = useSearchParams();
  const [vals, setVals] = useState<Record<string, string>>(() =>
    Object.fromEntries(FIELDS.map((f) => [f.key, sp.get(f.key) ?? f.def ?? ""])),
  );

  function apply() {
    const q = new URLSearchParams();
    for (const f of FIELDS) {
      const v = (vals[f.key] ?? "").trim();
      if (v) q.set(f.key, v);
    }
    router.replace("?" + q.toString());
  }

  const input = "min-h-9 rounded border border-gray-300 px-2 text-sm";
  return (
    <div className="sticky top-0 z-10 flex flex-wrap items-end gap-2 border-b bg-white px-4 py-2 print:hidden">
      {FIELDS.map((f) => (
        <label key={f.key} className="flex flex-col text-xs text-gray-600">
          {f.label}
          <input
            className={input}
            value={vals[f.key] ?? ""}
            placeholder={f.placeholder}
            onChange={(e) => setVals((s) => ({ ...s, [f.key]: e.target.value }))}
          />
        </label>
      ))}
      <button type="button" onClick={apply} className="min-h-9 rounded border border-gray-300 px-3 text-sm">
        Terapkan
      </button>
      <button
        type="button"
        onClick={() => window.print()}
        className="inline-flex min-h-9 items-center gap-1 rounded bg-[#01665a] px-3 text-sm font-semibold text-white"
      >
        <Printer className="h-4 w-4" /> Cetak / PDF
      </button>
    </div>
  );
}
