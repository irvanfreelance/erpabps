"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { SearchSelect } from "@/components/shared/search-select";
import { Time24Input, clockOutStamp, isCompleteHhmm } from "@/components/hrd/time-24-input";
import { btnPrimary, btnSecondary } from "@/components/ui/button";

type ExistingRow = {
  id: string;
  session_no?: number;
  clock_in_time: string | null;
  clock_out_time: string | null;
};

export function BackdateForm({
  employees = [],
}: {
  employees?: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [employeeId, setEmployeeId] = useState("");
  const [date, setDate] = useState("");
  const [inTime, setInTime] = useState("08:00");
  const [outTime, setOutTime] = useState("17:00");
  const [reason, setReason] = useState("");
  const [sessionNo, setSessionNo] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [existing, setExisting] = useState<ExistingRow[] | null>(null);

  const overnight = Boolean(inTime && outTime && outTime <= inTime);
  const employeeName = employees.find((row) => row.id === employeeId)?.name ?? "Karyawan";

  async function lookupExisting() {
    const params = new URLSearchParams({ employeeId, from: date, to: date });
    const res = await fetch(`/api/attendances?${params.toString()}`);
    const json = await res.json().catch(() => ({ rows: [] }));
    return (json.rows ?? []) as ExistingRow[];
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!employeeId) {
      toast.error("Pilih karyawan");
      return;
    }
    if (!date) {
      toast.error("Pilih tanggal presensi");
      return;
    }
    if (!isCompleteHhmm(inTime) || (outTime && !isCompleteHhmm(outTime))) {
      toast.error("Isi jam dalam format 24 jam HH:mm");
      return;
    }
    if (reason.trim().length < 3) {
      toast.error("Alasan koreksi/lupa absen wajib diisi");
      return;
    }

    setSubmitting(true);
    try {
      const rows = await lookupExisting();
      const target = rows.find((row) => Number(row.session_no ?? 1) === sessionNo);
      if (target) {
        setExisting(rows);
        setSubmitting(false);
        return;
      }
      await persist();
    } catch {
      toast.error("Terjadi kesalahan jaringan");
      setSubmitting(false);
    }
  }

  async function persist() {
    setSubmitting(true);
    try {
      const clockInAt = `${date}T${inTime}:00+07:00`;
      const clockOutAt = outTime ? clockOutStamp(date, inTime, outTime) : null;
      const res = await fetch("/api/attendances", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          backdate: true,
          employeeId,
          attendanceDate: date,
          sessionNo,
          clockInAt,
          clockOutAt,
          reason,
        }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        toast.error(typeof json.error === "string" ? json.error : "Ditolak");
        return;
      }
      toast.success("Presensi backdate berhasil disimpan");
      setReason("");
      setExisting(null);
      router.refresh();
    } catch {
      toast.error("Terjadi kesalahan jaringan");
    } finally {
      setSubmitting(false);
    }
  }

  const target = existing?.find((row) => Number(row.session_no ?? 1) === sessionNo);

  return (
    <form onSubmit={onSubmit} className="grid max-w-xl gap-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div>
        <label className="block text-[12px] font-semibold text-gray-700 mb-1">Karyawan</label>
        <SearchSelect
          value={employeeId}
          onChange={(value) => {
            setEmployeeId(value);
            setExisting(null);
          }}
          options={employees.map((row) => ({ value: row.id, label: row.name }))}
          placeholder="Pilih nama karyawan..."
        />
      </div>

      <div>
        <label className="block text-[12px] font-semibold text-gray-700 mb-1">Tanggal Kehadiran</label>
        <input
          type="date"
          className="w-full min-h-11 rounded-xl border border-gray-300 px-3 text-[13px] focus:outline-none focus:border-[var(--primary)]"
          value={date}
          onChange={(event) => {
            setDate(event.target.value);
            setExisting(null);
          }}
          required
        />
      </div>

      <div>
        <label className="block text-[12px] font-semibold text-gray-700 mb-1">Sesi</label>
        <input
          type="number"
          min={1}
          max={20}
          className="w-full min-h-11 rounded-xl border border-gray-300 px-3 text-[13px]"
          value={sessionNo}
          onChange={(event) => {
            setSessionNo(Math.max(1, Number(event.target.value) || 1));
            setExisting(null);
          }}
        />
        <p className="mt-1 text-[11px] text-gray-500">
          Sesi 1 mengikuti jadwal dan bisa dihitung telat. Sesi berikutnya pada hari yang sama tidak dihitung telat. Sesi kedua baru tersimpan setelah migrasi 0017 diterapkan.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-[12px] font-semibold text-gray-700 mb-1">Jam Masuk (WIB, 24 jam)</label>
          <Time24Input
            className="w-full min-h-11 rounded-xl border border-gray-300 px-3 text-[13px] focus:outline-none focus:border-[var(--primary)]"
            value={inTime}
            onChange={setInTime}
            ariaLabel="Jam masuk"
            required
          />
        </div>
        <div>
          <label className="block text-[12px] font-semibold text-gray-700 mb-1">
            Jam Pulang (WIB, opsional) {overnight ? <span className="text-sky-700">+1</span> : null}
          </label>
          <Time24Input
            className="w-full min-h-11 rounded-xl border border-gray-300 px-3 text-[13px] focus:outline-none focus:border-[var(--primary)]"
            value={outTime}
            onChange={setOutTime}
            ariaLabel="Jam pulang"
          />
        </div>
      </div>

      <div>
        <label className="block text-[12px] font-semibold text-gray-700 mb-1">Alasan Koreksi / Lupa Absen (Wajib)</label>
        <textarea
          rows={3}
          placeholder="Contoh: Lupa clock-in karena kendala jaringan di outlet, sudah konfirmasi atasan..."
          className="w-full rounded-xl border border-gray-300 p-3 text-[13px] focus:outline-none focus:border-[var(--primary)]"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          required
        />
      </div>

      {target && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[13px] text-amber-950">
          <p className="font-semibold">{employeeName} sudah punya sesi {sessionNo} pada {date}.</p>
          <p className="mt-1">
            Masuk {target.clock_in_time?.slice(0, 5) || "-"} → {inTime}
          </p>
          <p>
            Keluar {target.clock_out_time?.slice(0, 5) || "-"} → {outTime || "-"}
            {overnight ? " +1" : ""}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={btnPrimary} disabled={submitting} onClick={() => void persist()}>
              Timpa jam ini
            </button>
            <button type="button" className={btnSecondary} disabled={submitting} onClick={() => setExisting(null)}>
              Batal
            </button>
          </div>
        </div>
      )}

      <button className={btnPrimary} type="submit" disabled={submitting || Boolean(target)}>
        {submitting ? "Menyimpan..." : "Simpan Presensi Backdate"}
      </button>
    </form>
  );
}
