import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { GET as getOrgProfile } from "@/app/api/org-profile/route";
import { PrintToolbar } from "@/components/hrd/contract-print-toolbar";
import { fromRoute } from "@/lib/api/from-route";
import { checkPermission } from "@/lib/auth/rbac";
import { getServerSession } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { canAccessEmployee } from "@/lib/hrd/scope";
import { fallbackOrg, type OrgProfile } from "@/types/org";

export const dynamic = "force-dynamic";
export const metadata = { title: "Surat kontrak" };

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

function iso(v: unknown) {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return v == null ? "" : String(v).slice(0, 10);
}

function tanggal(v: unknown) {
  const d = iso(v);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return "-";
  const [y, m, day] = d.split("-").map(Number);
  return `${day} ${BULAN[m - 1]} ${y}`;
}

function rupiah(n: number) {
  return "Rp" + Math.round(n).toLocaleString("id-ID");
}

const KIND_LABEL: Record<string, string> = {
  earning_fixed: "per bulan",
  earning_hourly: "per jam",
  earning_daily: "per hari hadir",
};

type ContractRow = {
  id: string;
  sequence_no: number;
  start_date: string;
  end_date: string;
  status: string;
  stage_code: string;
  stage_name: string;
  duration_months: number;
  employee_id: string;
  full_name: string;
  employee_number: string | null;
  nik: string | null;
  gender: string | null;
  birth_date: string | null;
  address: string | null;
  position_name: string | null;
  location_name: string | null;
  pay_group_name: string | null;
  pay_frequency: string | null;
  daily_rate: string | null;
  hourly_rate: string | null;
};

/** Surat kontrak siap cetak (A4). Data diambil saat dicetak, tidak disimpan di file. */
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ signer?: string; signerTitle?: string; city?: string }>;
}) {
  const session = await getServerSession();
  if (!session) redirect("/login");
  if (!checkPermission(session.user.role, "contracts", "read")) redirect("/employees");
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const sp = await searchParams;
  const sql = getDb();

  const rows = (await sql`
    SELECT c.id::text, c.sequence_no, c.start_date, c.end_date, c.status,
           s.code AS stage_code, s.name AS stage_name, s.duration_months,
           e.id::text AS employee_id, e.full_name, e.employee_number, e.nik, e.gender, e.birth_date, e.address,
           e.daily_rate, e.hourly_rate,
           p.name AS position_name, l.name AS location_name, g.name AS pay_group_name, g.pay_frequency
    FROM employment_contracts c
    JOIN contract_stage_options s ON s.id = c.stage_option_id
    JOIN employees e ON e.id = c.employee_id
    LEFT JOIN positions p ON p.id = e.position_id
    LEFT JOIN locations l ON l.id = e.location_id
    LEFT JOIN pay_groups g ON g.id = e.pay_group_id
    WHERE c.id = ${id}::bigint
  `) as ContractRow[];
  const c = rows[0];
  if (!c) notFound();
  if (!(await canAccessEmployee(sql, session.user, c.employee_id))) redirect("/employees");

  const comps = (await sql`
    SELECT DISTINCT ON (sc.id) sc.name, sc.code, sc.component_type, esc.amount
    FROM employee_salary_components esc
    JOIN salary_components sc ON sc.id = esc.salary_component_id
    WHERE esc.employee_id = ${c.employee_id}::bigint
      AND sc.component_type IN ('earning_fixed', 'earning_hourly', 'earning_daily')
      AND esc.effective_from <= ${iso(c.end_date)}::date
      AND (esc.effective_until IS NULL OR esc.effective_until > ${iso(c.start_date)}::date)
    ORDER BY sc.id, esc.effective_from DESC, esc.id DESC
  `) as { name: string; code: string; component_type: string; amount: string }[];

  let org: OrgProfile;
  try {
    org = await fromRoute<OrgProfile>(await getOrgProfile());
  } catch {
    org = fallbackOrg();
  }

  const start = iso(c.start_date);
  const [y, m] = start.split("-").map(Number);
  const nomor = `${String(c.sequence_no).padStart(3, "0")}/PK-${c.employee_number ?? c.employee_id}/${ROMAN[(m || 1) - 1]}/${y || ""}`;
  const training = c.stage_code.startsWith("training");
  const judul = training ? "PERJANJIAN KERJA MASA PERCOBAAN (TRAINING)" : "PERJANJIAN KERJA WAKTU TERTENTU (PKWT)";
  const city = sp.city?.trim() || "Bandung";
  const signer = sp.signer?.trim() || "";
  const signerTitle = sp.signerTitle?.trim() || "HRD";
  const blank = "............................................";
  const wages: { label: string; value: string }[] = comps.map((k) => ({
    label: k.name,
    value: `${rupiah(Number(k.amount))} ${KIND_LABEL[k.component_type] ?? ""}`.trim(),
  }));
  if (!wages.length && Number(c.daily_rate ?? 0) > 0) wages.push({ label: "Upah harian", value: `${rupiah(Number(c.daily_rate))} per hari hadir` });
  if (!wages.length && Number(c.hourly_rate ?? 0) > 0) wages.push({ label: "Upah per jam", value: `${rupiah(Number(c.hourly_rate))} per jam` });

  const cell = "py-0.5 pr-2 align-top";
  return (
    <div className="min-h-screen bg-gray-100 print:bg-white">
      <Suspense fallback={null}>
        <PrintToolbar />
      </Suspense>
      <article className="mx-auto my-6 w-[210mm] min-h-[297mm] bg-white p-[20mm] text-[12pt] leading-relaxed text-black shadow print:my-0 print:shadow-none">
        <header className="mb-4 border-b-2 border-black pb-2 text-center">
          <div className="text-[15pt] font-bold uppercase">{org.nama}</div>
          {org.tagline ? <div className="text-[10pt]">{org.tagline}</div> : null}
        </header>
        <h1 className="m-0 text-center text-[13pt] font-bold underline">{judul}</h1>
        <p className="mt-0 text-center">Nomor: {nomor}</p>

        <p>Pada hari ini, tanggal {tanggal(c.start_date)}, yang bertanda tangan di bawah ini:</p>
        <table className="mb-2 ml-4">
          <tbody>
            <tr><td className={cell}>Nama</td><td className={cell}>:</td><td className={cell}>{signer || blank}</td></tr>
            <tr><td className={cell}>Jabatan</td><td className={cell}>:</td><td className={cell}>{signerTitle}</td></tr>
          </tbody>
        </table>
        <p>bertindak untuk dan atas nama <b>{org.nama}</b>, selanjutnya disebut <b>PIHAK PERTAMA</b>.</p>
        <table className="mb-2 ml-4">
          <tbody>
            <tr><td className={cell}>Nama</td><td className={cell}>:</td><td className={cell}><b>{c.full_name}</b></td></tr>
            <tr><td className={cell}>No. karyawan</td><td className={cell}>:</td><td className={cell}>{c.employee_number || "-"}</td></tr>
            <tr><td className={cell}>NIK</td><td className={cell}>:</td><td className={cell}>{c.nik || blank}</td></tr>
            <tr><td className={cell}>Tanggal lahir</td><td className={cell}>:</td><td className={cell}>{c.birth_date ? tanggal(c.birth_date) : blank}</td></tr>
            <tr><td className={cell}>Jenis kelamin</td><td className={cell}>:</td><td className={cell}>{c.gender === "M" || c.gender === "L" ? "Laki-laki" : c.gender === "F" || c.gender === "P" ? "Perempuan" : c.gender || blank}</td></tr>
            <tr><td className={cell}>Alamat</td><td className={cell}>:</td><td className={cell}>{c.address || blank}</td></tr>
          </tbody>
        </table>
        <p>bertindak untuk dan atas nama diri sendiri, selanjutnya disebut <b>PIHAK KEDUA</b>.</p>
        <p>Kedua belah pihak sepakat mengikatkan diri dalam perjanjian kerja dengan ketentuan sebagai berikut:</p>

        <h2 className="mb-1 mt-3 text-center text-[12pt] font-bold">Pasal 1<br />Jabatan dan Penempatan</h2>
        <p>PIHAK PERTAMA menerima PIHAK KEDUA sebagai <b>{c.position_name || blank}</b> dengan penempatan di <b>{c.location_name || blank}</b>. PIHAK KEDUA bersedia ditempatkan di lokasi lain sesuai kebutuhan perusahaan.</p>

        <h2 className="mb-1 mt-3 text-center text-[12pt] font-bold">Pasal 2<br />Jangka Waktu</h2>
        <p>Perjanjian ini berlaku untuk tahap <b>{c.stage_name}</b> (perjanjian ke-{c.sequence_no}) selama {c.duration_months} bulan, terhitung sejak <b>{tanggal(c.start_date)}</b> sampai dengan <b>{tanggal(c.end_date)}</b>. Perpanjangan atau peningkatan tahap dituangkan dalam perjanjian tersendiri.</p>

        <h2 className="mb-1 mt-3 text-center text-[12pt] font-bold">Pasal 3<br />Waktu Kerja</h2>
        <p>Waktu kerja mengikuti jadwal shift yang ditetapkan PIHAK PERTAMA. Kehadiran dicatat melalui aplikasi presensi. Kerja di luar jadwal yang disetujui atasan dihitung sebagai lembur sesuai ketentuan perusahaan.</p>

        <h2 className="mb-1 mt-3 text-center text-[12pt] font-bold">Pasal 4<br />Upah</h2>
        {wages.length ? (
          <>
            <p className="mb-1">PIHAK KEDUA menerima upah ({c.pay_group_name || "sesuai kelompok gaji"}) dengan rincian:</p>
            <table className="mb-2 ml-4">
              <tbody>
                {wages.map((w) => (
                  <tr key={w.label}><td className={cell}>{w.label}</td><td className={cell}>:</td><td className={cell}>{w.value}</td></tr>
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <p>PIHAK KEDUA menerima upah sebesar {blank} sesuai ketentuan perusahaan.</p>
        )}
        <p>Upah dibayarkan {c.pay_frequency === "weekly" ? "setiap minggu" : "setiap bulan"} setelah dikurangi kewajiban yang berlaku (kasbon dan potongan lain yang disepakati).</p>

        <h2 className="mb-1 mt-3 text-center text-[12pt] font-bold">Pasal 5<br />Kewajiban PIHAK KEDUA</h2>
        <ol className="mt-0 pl-6">
          <li>Melaksanakan tugas dengan penuh tanggung jawab dan menaati peraturan perusahaan.</li>
          <li>Menjaga kebersihan, mutu produk, serta nama baik perusahaan.</li>
          <li>Menjaga kerahasiaan resep, data, dan informasi perusahaan.</li>
        </ol>

        <h2 className="mb-1 mt-3 text-center text-[12pt] font-bold">Pasal 6<br />Berakhirnya Perjanjian</h2>
        <p>Perjanjian berakhir pada tanggal yang tercantum di Pasal 2, atau lebih awal apabila PIHAK KEDUA mengundurkan diri dengan pemberitahuan paling lambat 30 hari sebelumnya, atau melakukan pelanggaran berat terhadap peraturan perusahaan.</p>

        <h2 className="mb-1 mt-3 text-center text-[12pt] font-bold">Pasal 7<br />Penutup</h2>
        <p>Hal yang belum diatur dalam perjanjian ini mengikuti peraturan perusahaan dan peraturan perundang-undangan yang berlaku. Perjanjian ini dibuat rangkap dua dan mempunyai kekuatan hukum yang sama.</p>

        <p className="mt-6">{city}, {tanggal(c.start_date)}</p>
        <div className="mt-2 grid grid-cols-2 gap-8 text-center">
          <div>
            <div>PIHAK PERTAMA</div>
            <div className="h-24" />
            <div className="font-bold underline">{signer || blank}</div>
            <div>{signerTitle}</div>
          </div>
          <div>
            <div>PIHAK KEDUA</div>
            <div className="h-24" />
            <div className="font-bold underline">{c.full_name}</div>
            <div>{c.position_name || ""}</div>
          </div>
        </div>
      </article>
    </div>
  );
}
