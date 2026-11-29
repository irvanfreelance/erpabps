"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, Filter, RotateCcw, Search, Upload } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { downloadXlsx } from "@/lib/utils/export-xlsx";
import { btnPrimary, btnSecondary } from "@/components/ui/button";
import { FingerprintImportModal } from "@/components/hrd/fingerprint-import-modal";
import { Time24Input, clockOutStamp, isCompleteHhmm } from "@/components/hrd/time-24-input";

export type AttendanceItem = {
  id: string;
  employee_id: string;
  full_name: string;
  employee_number: string | null;
  employee_type: string | null;
  attendance_date: string;
  session_no?: number;
  clock_in_time: string | null;
  clock_out_time: string | null;
  clock_in_at: string | null;
  clock_out_at: string | null;
  status: string;
  late_minutes: number;
  payable_minutes: number;
  clock_in_status: string;
  outside_radius_note: string | null;
  late_reason: string | null;
  backdate_reason: string | null;
  location_name: string | null;
  shift_code: string | null;
  shift_name: string | null;
};

type TimeDraft = { clockIn: string; clockOut: string };

function rowKey(row: Pick<AttendanceItem, "employee_id" | "attendance_date" | "session_no">) {
  return `${row.employee_id}|${row.attendance_date}|${row.session_no ?? 1}`;
}

function spansNextDay(clockIn: string, clockOut: string) {
  return Boolean(clockIn && clockOut && clockOut <= clockIn);
}

function hhmm(value: string | null) {
  return value ? value.slice(0, 5) : "";
}

function toWibStamp(date: string, time: string) {
  const clock = time.length === 5 ? `${time}:00` : time;
  return `${date}T${clock}+07:00`;
}

export function AttendancesTable({
  initialRows,
  locations = [],
  employeeTypes = [],
  isSuperadmin = false,
  canCorrect = false,
}: {
  initialRows: AttendanceItem[];
  locations?: { id: string; name: string }[];
  employeeTypes?: { code: string; name: string }[];
  isSuperadmin?: boolean;
  canCorrect?: boolean;
}) {
  const router = useRouter();
  // Advanced Filter States
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStartDate, setFilterStartDate] = useState("");
  const [filterEndDate, setFilterEndDate] = useState("");
  const [filterType, setFilterType] = useState("");
  const [filterLocation, setFilterLocation] = useState("");
  const [filterRadiusStatus, setFilterRadiusStatus] = useState("");
  const [filterLate, setFilterLate] = useState("");

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [openFingerprintModal, setOpenFingerprintModal] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, TimeDraft>>({});
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkIn, setBulkIn] = useState("");
  const [bulkOut, setBulkOut] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [overlay, setOverlay] = useState<{ stamp: AttendanceItem[]; rows: AttendanceItem[] } | null>(null);
  const sourceRows = overlay?.stamp === initialRows ? overlay.rows : initialRows;

  // Client-side filtering across fields
  const filteredData = useMemo(() => {
    return sourceRows.filter((row) => {
      // 1. Search term (Nama, NIK, Keterangan)
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchName = row.full_name?.toLowerCase().includes(q);
        const matchNik = row.employee_number?.toLowerCase().includes(q);
        const matchNote = row.outside_radius_note?.toLowerCase().includes(q);
        const matchLateReason = row.late_reason?.toLowerCase().includes(q);
        const matchLoc = row.location_name?.toLowerCase().includes(q);
        if (!matchName && !matchNik && !matchNote && !matchLateReason && !matchLoc) {
          return false;
        }
      }

      // 2. Date Range
      if (filterStartDate && row.attendance_date < filterStartDate) return false;
      if (filterEndDate && row.attendance_date > filterEndDate) return false;

      // 3. Employee Type
      if (filterType && row.employee_type !== filterType) return false;

      // 4. Location Name
      if (filterLocation && row.location_name !== filterLocation) return false;

      // 5. Status Radius
      if (filterRadiusStatus && row.clock_in_status !== filterRadiusStatus) return false;

      // 6. Terlambat
      if (filterLate === "late" && Number(row.late_minutes || 0) <= 0) return false;
      if (filterLate === "on_time" && Number(row.late_minutes || 0) > 0) return false;

      return true;
    });
  }, [
    sourceRows,
    searchTerm,
    filterStartDate,
    filterEndDate,
    filterType,
    filterLocation,
    filterRadiusStatus,
    filterLate,
  ]);

  const resetFilters = () => {
    setSearchTerm("");
    setFilterStartDate("");
    setFilterEndDate("");
    setFilterType("");
    setFilterLocation("");
    setFilterRadiusStatus("");
    setFilterLate("");
  };

  const clockOf = (row: AttendanceItem) => {
    const draft = drafts[rowKey(row)];
    return {
      clockIn: draft?.clockIn ?? hhmm(row.clock_in_time),
      clockOut: draft?.clockOut ?? hhmm(row.clock_out_time),
    };
  };

  const isDirty = (row: AttendanceItem) => {
    const draft = drafts[rowKey(row)];
    if (!draft) return false;
    return draft.clockIn !== hhmm(row.clock_in_time) || draft.clockOut !== hhmm(row.clock_out_time);
  };

  const dirtyRows = useMemo(
    () =>
      sourceRows.filter((row) => {
        if (deletedIds.includes(String(row.id))) return false;
        const draft = drafts[rowKey(row)];
        if (!draft) return false;
        return draft.clockIn !== hhmm(row.clock_in_time) || draft.clockOut !== hhmm(row.clock_out_time);
      }),
    [sourceRows, drafts, deletedIds],
  );
  const totalChanges = dirtyRows.length + deletedIds.length;

  const confirmLeave = () => {
    if (dirtyRows.length === 0) return true;
    return window.confirm("Ada koreksi yang belum disimpan. Lanjutkan tanpa menyimpan?");
  };

  useEffect(() => {
    const onLeave = (event: BeforeUnloadEvent) => {
      if (dirtyRows.length === 0) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [dirtyRows.length]);

  const writeDraft = (row: AttendanceItem, patch: Partial<TimeDraft>) => {
    setDrafts((prev) => {
      const current = prev[rowKey(row)] ?? {
        clockIn: hhmm(row.clock_in_time),
        clockOut: hhmm(row.clock_out_time),
      };
      return { ...prev, [rowKey(row)]: { ...current, ...patch } };
    });
  };

  const applyBulk = (field: keyof TimeDraft, value: string) => {
    if (!value) {
      toast.error("Isi jam yang akan diterapkan");
      return;
    }
    const chosen = new Set(selectedIds);
    if (chosen.size === 0) {
      toast.error("Pilih baris terlebih dahulu");
      return;
    }
    setDrafts((prev) => {
      const next = { ...prev };
      for (const row of sourceRows) {
        if (!chosen.has(String(row.id))) continue;
        const current = next[rowKey(row)] ?? {
          clockIn: hhmm(row.clock_in_time),
          clockOut: hhmm(row.clock_out_time),
        };
        next[rowKey(row)] = { ...current, [field]: value };
      }
      return next;
    });
  };

  const cancelEdits = () => {
    setDrafts({});
    setDeletedIds([]);
    setReason("");
    setSelectedIds([]);
    setBulkIn("");
    setBulkOut("");
    setConfirmOpen(false);
    setEditMode(false);
  };

  const toggleDelete = (id: string) => {
    setDeletedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const requestSave = () => {
    if (totalChanges === 0) return;
    if (reason.trim().length < 3) {
      toast.error("Alasan koreksi minimal 3 karakter");
      return;
    }
    const invalid = dirtyRows.find((row) => {
      const times = clockOf(row);
      if (!isCompleteHhmm(times.clockIn)) return true;
      return Boolean(times.clockOut) && !isCompleteHhmm(times.clockOut);
    });
    if (invalid) {
      toast.error(`Isi jam dalam format 24 jam HH:mm untuk ${invalid.full_name} (${invalid.attendance_date})`);
      return;
    }
    setConfirmOpen(true);
  };

  const saveEdits = async () => {
    if (totalChanges === 0) return;
    setConfirmOpen(false);
    setSaving(true);
    try {
      const res = await fetch("/api/attendances/bulk", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: reason.trim(),
          rows: dirtyRows.map((row) => {
            const times = clockOf(row);
            return {
              employeeId: row.employee_id,
              attendanceDate: row.attendance_date,
              sessionNo: row.session_no ?? 1,
              clockInAt: toWibStamp(row.attendance_date, times.clockIn),
              clockOutAt: times.clockOut ? clockOutStamp(row.attendance_date, times.clockIn, times.clockOut) : null,
            };
          }),
          deleteIds: deletedIds,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(typeof json.error === "string" ? json.error : "Koreksi ditolak");
        return;
      }
      const saved = new Map<string, { lateMinutes: number; payableMinutes: number }>(
        (json.results ?? []).map((item: { employeeId: string; attendanceDate: string; sessionNo?: number; lateMinutes: number; payableMinutes: number }) => [
          `${item.employeeId}|${item.attendanceDate}|${item.sessionNo ?? 1}`,
          item,
        ]),
      );
      const deletedSet = new Set(deletedIds);
      setOverlay({
        stamp: initialRows,
        rows: sourceRows
          .filter((row) => !deletedSet.has(String(row.id)))
          .map((row) => {
            const times = clockOf(row);
            const hit = saved.get(rowKey(row));
            if (!hit) return row;
            return {
              ...row,
              clock_in_time: `${times.clockIn}:00`,
              clock_out_time: times.clockOut ? `${times.clockOut}:00` : null,
              late_minutes: hit.lateMinutes,
              payable_minutes: hit.payableMinutes,
              clock_in_status: "hr_backdate",
              backdate_reason: reason.trim(),
            };
          }),
      });
      cancelEdits();
      toast.success("Koreksi kehadiran disimpan");
      router.refresh();
    } catch {
      toast.error("Terjadi kesalahan jaringan. Tidak ada yang dipastikan tersimpan.");
    } finally {
      setSaving(false);
    }
  };

  const columns: Column<AttendanceItem>[] = [
    {
      key: "attendance_date",
      label: "Tanggal",
      width: "110px",
      render: (row) => (
        <span>
          {row.attendance_date}
          {Number(row.session_no) > 1 ? ` · sesi ${row.session_no}` : ""}
        </span>
      ),
    },
    {
      key: "full_name",
      label: "Nama Karyawan",
      render: (r) => (
        <div>
          <div className="font-semibold text-gray-900">{r.full_name}</div>
          <div className="text-[11px] text-gray-400">
            {r.employee_number || "-"} · {r.employee_type ? r.employee_type.toUpperCase() : "OUTLET"}
          </div>
        </div>
      ),
    },
    {
      key: "location_name",
      label: "Lokasi",
      render: (r) => r.location_name || "-",
    },
    {
      key: "shift",
      label: "Jadwal/Shift",
      render: (r) => r.shift_name || r.shift_code || (r.employee_type === "dapur" ? "Dapur (Jam)" : "Office"),
    },
    {
      key: "clock_in_time",
      label: "Jam Masuk",
      render: (r) =>
        editMode ? (
          <Time24Input
            ariaLabel={`Jam masuk ${r.full_name}`}
            className="min-h-10 w-[7.4rem] rounded-lg border border-gray-300 px-2 text-[13px]"
            value={clockOf(r).clockIn}
            onChange={(value) => writeDraft(r, { clockIn: value })}
          />
        ) : (
          <span className="font-medium text-emerald-700">
            {r.clock_in_time ? r.clock_in_time.slice(0, 5) : "-"}
          </span>
        ),
    },
    {
      key: "clock_out_time",
      label: "Jam Keluar",
      render: (r) =>
        editMode ? (
          <span className="inline-flex items-center gap-1">
            <Time24Input
              ariaLabel={`Jam keluar ${r.full_name}`}
              className="min-h-10 w-[7.4rem] rounded-lg border border-gray-300 px-2 text-[13px]"
              value={clockOf(r).clockOut}
              onChange={(value) => writeDraft(r, { clockOut: value })}
            />
            {spansNextDay(clockOf(r).clockIn, clockOf(r).clockOut) && (
              <span className="text-[11px] font-semibold text-sky-700">+1</span>
            )}
          </span>
        ) : (
          <span className="font-medium text-blue-700">
            {r.clock_out_time ? r.clock_out_time.slice(0, 5) : "-"}
            {r.clock_in_time && r.clock_out_time && spansNextDay(r.clock_in_time.slice(0, 5), r.clock_out_time.slice(0, 5)) ? " +1" : ""}
          </span>
        ),
    },
    {
      key: "late_minutes",
      label: "Keterlambatan",
      numeric: true,
      render: (r) => (
        <div>
          {r.clock_in_status === "absent" ? (
            <span className="text-[12px] text-gray-400">-</span>
          ) : r.late_minutes > 0 ? (
            <span className="inline-flex items-center rounded-md bg-red-50 px-2 py-0.5 text-[12px] font-bold text-red-700">
              {r.late_minutes} mnt
            </span>
          ) : (
            <span className="text-[12px] text-gray-400">Tepat Waktu</span>
          )}
          {r.late_reason && (
            <div className="text-[11px] text-gray-500 italic max-w-xs truncate" title={r.late_reason}>
              Alasan: {r.late_reason}
            </div>
          )}
        </div>
      ),
      exportValue: (r) => `${r.late_minutes} menit${r.late_reason ? ` (${r.late_reason})` : ""}`,
    },
    {
      key: "clock_in_status",
      label: "Status Radius",
      render: (r) => (
        <div>
          <span
            className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
              r.clock_in_status === "valid"
                ? "bg-emerald-100 text-emerald-800"
                : r.clock_in_status === "outside_radius"
                  ? "bg-amber-100 text-amber-800"
                  : r.clock_in_status === "absent"
                    ? "bg-red-100 text-red-800"
                    : "bg-blue-100 text-blue-800"
            }`}
          >
            {r.clock_in_status === "valid"
              ? "Dalam Radius"
              : r.clock_in_status === "outside_radius"
                ? "Luar Radius"
                : r.clock_in_status === "absent"
                  ? "Tidak Hadir"
                  : r.clock_in_status}
          </span>
          {r.outside_radius_note && (
            <div className="text-[11px] text-gray-500 italic max-w-xs truncate" title={r.outside_radius_note}>
              Ket: {r.outside_radius_note}
            </div>
          )}
          {editMode && !String(r.id).startsWith("absent-") && (
            <button
              type="button"
              onClick={() => toggleDelete(String(r.id))}
              className={`mt-1 self-start rounded px-2 py-0.5 text-[11px] font-semibold ${
                deletedIds.includes(String(r.id))
                  ? "bg-red-600 text-white"
                  : "border border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
              }`}
            >
              {deletedIds.includes(String(r.id)) ? "Akan dihapus (Batal)" : "Hapus baris"}
            </button>
          )}
        </div>
      ),
      exportValue: (r) =>
        r.clock_in_status === "valid"
          ? "Dalam Radius"
          : r.clock_in_status === "absent"
            ? "Tidak Hadir"
            : `${r.clock_in_status}${r.outside_radius_note ? ` (${r.outside_radius_note})` : ""}`,
    },
  ];

  const handleExportExcel = async () => {
    await downloadXlsx({
      filename: `Rekap_Kehadiran_${new Date().toISOString().slice(0, 10)}`,
      sheetName: "Kehadiran",
      columns: [
        { key: "attendance_date", label: "Tanggal" },
        { key: "full_name", label: "Nama Karyawan" },
        { key: "employee_number", label: "NIK / No. Karyawan" },
        { key: "employee_type", label: "Jenis Karyawan", exportValue: (r) => r.employee_type?.toUpperCase() || "OUTLET" },
        { key: "location_name", label: "Lokasi" },
        { key: "clock_in_time", label: "Masuk (WIB)" },
        { key: "clock_out_time", label: "Keluar (WIB)" },
        { key: "late_minutes", label: "Keterlambatan (Menit)" },
        { key: "late_reason", label: "Alasan Telat" },
        { key: "clock_in_status", label: "Status Kehadiran" },
        { key: "outside_radius_note", label: "Alasan Luar Radius" },
      ],
      rows: filteredData,
    });
  };

  return (
    <div className="space-y-4">
      {/* Search & Action Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
          <input
            type="text"
            placeholder="Cari nama, nomor karyawan, atau catatan alasan..."
            className="w-full rounded-xl border border-gray-300 pl-9 pr-3 py-2 text-[13px] focus:border-[var(--primary)] focus:outline-none"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canCorrect && (
            <>
              <button
                type="button"
                onClick={() => {
                  if (editMode) {
                    if (!confirmLeave()) return;
                    cancelEdits();
                    return;
                  }
                  setEditMode(true);
                }}
                className={`inline-flex min-h-10 items-center rounded-xl px-3 text-[13px] font-semibold ${
                  editMode ? "bg-amber-100 text-amber-900" : "border border-amber-600 bg-white text-amber-800"
                }`}
              >
                Mode Koreksi
              </button>
              <Link
                href="/attendances/backdate"
                onClick={(e) => {
                  if (!confirmLeave()) e.preventDefault();
                }}
                className="inline-flex min-h-10 items-center rounded-xl border border-gray-300 px-3 text-[13px] font-semibold text-gray-700"
              >
                Tambah tanggal kosong
              </Link>
            </>
          )}
          {isSuperadmin && (
            <button
              type="button"
              onClick={() => setOpenFingerprintModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-600 bg-white px-3 py-2 text-[13px] font-semibold text-emerald-700 shadow-sm hover:bg-emerald-50 transition-all"
            >
              <Upload className="h-4 w-4" />
              <span>Import Fingerprint</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAdvanced(!showAdvanced)}
            className={`${btnSecondary} flex items-center gap-1.5`}
          >
            <Filter className="h-4 w-4" />
            <span>Filter Lanjutan</span>
            {(filterStartDate || filterEndDate || filterType || filterLocation || filterRadiusStatus || filterLate) && (
              <span className="h-2 w-2 rounded-full bg-[var(--primary)]" />
            )}
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className={`${btnPrimary} flex items-center gap-1.5`}
          >
            <Download className="h-4 w-4" />
            <span>Export Excel</span>
          </button>
        </div>
      </div>

      {/* Advanced Filter Panel */}
      {showAdvanced && (
        <div className="rounded-2xl border border-gray-200 bg-[#fbfdfd] p-4 shadow-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-gray-600 mb-1">Dari Tanggal</label>
              <input
                type="date"
                className="w-full rounded-xl border border-gray-300 p-2 text-[12px] bg-white focus:outline-none"
                value={filterStartDate}
                onChange={(e) => setFilterStartDate(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-gray-600 mb-1">Sampai Tanggal</label>
              <input
                type="date"
                className="w-full rounded-xl border border-gray-300 p-2 text-[12px] bg-white focus:outline-none"
                value={filterEndDate}
                onChange={(e) => setFilterEndDate(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-gray-600 mb-1">Jenis Karyawan</label>
              <select
                className="w-full rounded-xl border border-gray-300 p-2 text-[12px] bg-white focus:outline-none"
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
              >
                <option value="">Semua Jenis</option>
                {employeeTypes.map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-gray-600 mb-1">Lokasi</label>
              <select
                className="w-full rounded-xl border border-gray-300 p-2 text-[12px] bg-white focus:outline-none"
                value={filterLocation}
                onChange={(e) => setFilterLocation(e.target.value)}
              >
                <option value="">Semua Lokasi</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.name}>
                    {loc.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-gray-600 mb-1">Radius Presensi</label>
              <select
                className="w-full rounded-xl border border-gray-300 p-2 text-[12px] bg-white focus:outline-none"
                value={filterRadiusStatus}
                onChange={(e) => setFilterRadiusStatus(e.target.value)}
              >
                <option value="">Semua Status Radius</option>
                <option value="valid">Di Dalam Radius</option>
                <option value="outside_radius">Di Luar Radius</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-gray-600 mb-1">Status Keterlambatan</label>
              <select
                className="w-full rounded-xl border border-gray-300 p-2 text-[12px] bg-white focus:outline-none"
                value={filterLate}
                onChange={(e) => setFilterLate(e.target.value)}
              >
                <option value="">Semua</option>
                <option value="late">Hanya yang Terlambat</option>
                <option value="on_time">Tepat Waktu</option>
              </select>
            </div>
            <div className="sm:col-span-2 flex items-end justify-end">
              <button
                type="button"
                onClick={resetFilters}
                className="text-[12px] text-gray-600 hover:text-red-600 flex items-center gap-1 py-2 px-3 rounded-lg hover:bg-gray-100 transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Semua Filter
              </button>
            </div>
          </div>
        </div>
      )}

      {editMode && (
        <div className="sticky bottom-2 z-30 space-y-3 rounded-2xl border border-amber-200 bg-white p-3 shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
            <span className="font-semibold text-amber-900">
              {totalChanges} perubahan belum disimpan · {selectedIds.length} baris dipilih
            </span>
            <button
              type="button"
              className="text-[12px] font-semibold text-[var(--primary)]"
              onClick={() => setSelectedIds(filteredData.map((row) => String(row.id)))}
            >
              Pilih semua hasil filter ({filteredData.length})
            </button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-[12px] font-semibold text-gray-600">
              Set jam masuk
              <div className="mt-1 flex gap-1">
                <Time24Input value={bulkIn} onChange={setBulkIn} ariaLabel="Set jam masuk" className="min-h-10 w-full rounded-lg border px-2" />
                <button type="button" className="rounded-lg bg-gray-100 px-2 text-[12px]" onClick={() => applyBulk("clockIn", bulkIn)}>Terapkan</button>
              </div>
            </label>
            <label className="text-[12px] font-semibold text-gray-600">
              Set jam keluar
              <div className="mt-1 flex gap-1">
                <Time24Input value={bulkOut} onChange={setBulkOut} ariaLabel="Set jam keluar" className="min-h-10 w-full rounded-lg border px-2" />
                <button type="button" className="rounded-lg bg-gray-100 px-2 text-[12px]" onClick={() => applyBulk("clockOut", bulkOut)}>Terapkan</button>
              </div>
            </label>
            <label className="text-[12px] font-semibold text-gray-600 sm:col-span-2">
              Alasan koreksi
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Wajib, dipakai untuk semua baris yang disimpan"
                className="mt-1 min-h-10 w-full rounded-lg border px-2 text-[13px] font-normal"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={saving || totalChanges === 0}
              onClick={requestSave}
              className={`${btnPrimary} disabled:opacity-40`}
            >
              {saving ? "Menyimpan..." : `Simpan ${totalChanges} perubahan`}
            </button>
            <button type="button" onClick={cancelEdits} className={btnSecondary} disabled={saving}>
              Batal
            </button>
          </div>
        </div>
      )}

      {confirmOpen && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/40 p-3 sm:items-center">
          <div className="max-h-[80vh] w-full max-w-lg overflow-auto rounded-2xl bg-white p-4 shadow-xl">
            <h2 className="text-[16px] font-bold text-gray-900">Konfirmasi menimpa kehadiran</h2>
            <p className="mt-1 text-[12px] text-gray-500">
              Bandingkan jam lama dan jam baru. Jam keluar yang lebih kecil dari jam masuk dicatat pada hari berikutnya (+1).
            </p>
            <ul className="mt-3 space-y-2 text-[13px]">
              {dirtyRows.map((row) => {
                const times = clockOf(row);
                const oldIn = hhmm(row.clock_in_time) || "-";
                const oldOut = hhmm(row.clock_out_time) || "-";
                return (
                  <li key={rowKey(row)} className="rounded-xl bg-gray-50 px-3 py-2">
                    <div className="font-semibold text-gray-900">
                      {row.full_name} · {row.attendance_date}
                      {Number(row.session_no) > 1 ? ` · sesi ${row.session_no}` : ""}
                    </div>
                    <div className="text-gray-600">
                      Masuk {oldIn} → {times.clockIn}
                    </div>
                    <div className="text-gray-600">
                      Keluar {oldOut} → {times.clockOut || "-"}
                      {spansNextDay(times.clockIn, times.clockOut) ? " +1" : ""}
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className={btnPrimary} disabled={saving} onClick={() => void saveEdits()}>
                Timpa dan simpan
              </button>
              <button type="button" className={btnSecondary} disabled={saving} onClick={() => setConfirmOpen(false)}>
                Kembali mengedit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* List Table with Pagination */}
      <DataTable
        data={filteredData}
        columns={columns}
        selectable={editMode}
        selectedIds={selectedIds}
        onSelectionChange={setSelectedIds}
        rowClassName={(row) => (isDirty(row) ? "bg-amber-50" : "")}
        beforePageChange={confirmLeave}
        exportFilename={`Rekap_Kehadiran_${new Date().toISOString().slice(0, 10)}`}
      />

      {/* Modal Import Fingerprint */}
      <FingerprintImportModal
        open={openFingerprintModal}
        onClose={() => setOpenFingerprintModal(false)}
      />
    </div>
  );
}
