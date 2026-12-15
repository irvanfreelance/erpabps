"use client";

import { Printer } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

/** Toolbar cetak: isi nama penandatangan, kota, lalu cetak / simpan PDF dari browser. */
export function PrintToolbar() {
  const router = useRouter();
  const sp = useSearchParams();
  const [signer, setSigner] = useState(sp.get("signer") ?? "");
  const [signerTitle, setSignerTitle] = useState(sp.get("signerTitle") ?? "HRD");
  const [city, setCity] = useState(sp.get("city") ?? "Bandung");

  function apply() {
    const q = new URLSearchParams();
    if (signer.trim()) q.set("signer", signer.trim());
    if (signerTitle.trim()) q.set("signerTitle", signerTitle.trim());
    if (city.trim()) q.set("city", city.trim());
    router.replace(`?${q.toString()}`);
  }

  const input = "min-h-9 rounded border border-gray-300 px-2 text-sm";
  return (
    <div className="sticky top-0 z-10 flex flex-wrap items-end gap-2 border-b bg-white px-4 py-2 print:hidden">
      <label className="flex flex-col text-xs text-gray-600">
        Penandatangan
        <input className={input} value={signer} onChange={(e) => setSigner(e.target.value)} placeholder="Nama HRD / pemilik" />
      </label>
      <label className="flex flex-col text-xs text-gray-600">
        Jabatan
        <input className={input} value={signerTitle} onChange={(e) => setSignerTitle(e.target.value)} />
      </label>
      <label className="flex flex-col text-xs text-gray-600">
        Kota
        <input className={input} value={city} onChange={(e) => setCity(e.target.value)} />
      </label>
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
