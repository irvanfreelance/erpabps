import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { GET as getOrgProfile } from "@/app/api/org-profile/route";
import { PrintToolbar } from "@/components/hrd/contract-print-toolbar";
import { fromRoute } from "@/lib/api/from-route";
import { checkPermission } from "@/lib/auth/rbac";
import { getServerSession } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { canAccessEmployee } from "@/lib/hrd/scope";
import { resolveSetting } from "@/lib/hrd/settings";
import { fallbackOrg, type OrgProfile } from "@/types/org";

export const dynamic = "force-dynamic";
export const metadata = { title: "Surat kontrak" };

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

function iso(v: unknown) {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return v == null ? "" : String(v).slice(0, 10);
}

function parts(v: unknown) {
  const d = iso(v);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  const [y, m, day] = d.split("-").map(Number);
  return { y, m, day, dow: new Date(Date.UTC(y, m - 1, day)).getUTCDay() };
}

function tanggal(v: unknown) {
  const p = parts(v);
  return p ? `${p.day} ${BULAN[p.m - 1]} ${p.y}` : "-";
}

function addDays(v: unknown, n: number) {
  const p = parts(v);
  if (!p) return "";
  return new Date(Date.UTC(p.y, p.m - 1, p.day + n)).toISOString().slice(0, 10);
}

function addMonths(v: unknown, n: number) {
  const p = parts(v);
  if (!p) return "";
  return new Date(Date.UTC(p.y, p.m - 1 + n, p.day)).toISOString().slice(0, 10);
}

function rupiah(n: number) {
  return "Rp. " + Math.round(n).toLocaleString("id-ID");
}

const SATUAN = ["", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan", "sepuluh", "sebelas"];
function terbilang(n: number): string {
  n = Math.floor(n);
  if (n < 12) return SATUAN[n];
  if (n < 20) return `${terbilang(n - 10)} belas`;
  if (n < 100) return `${terbilang(Math.floor(n / 10))} puluh ${terbilang(n % 10)}`.trim();
  if (n < 200) return `seratus ${terbilang(n - 100)}`.trim();
  if (n < 1000) return `${terbilang(Math.floor(n / 100))} ratus ${terbilang(n % 100)}`.trim();
  if (n < 2000) return `seribu ${terbilang(n - 1000)}`.trim();
  if (n < 1e6) return `${terbilang(Math.floor(n / 1000))} ribu ${terbilang(n % 1000)}`.trim();
  if (n < 1e9) return `${terbilang(Math.floor(n / 1e6))} juta ${terbilang(n % 1e6)}`.trim();
  return `${terbilang(Math.floor(n / 1e9))} miliar ${terbilang(n % 1e9)}`.trim();
}

type ContractRow = {
  id: string;
  sequence_no: number;
  start_date: string;
  end_date: string;
  stage_name: string;
  duration_months: number;
  employee_id: string;
  full_name: string;
  employee_number: string | null;
  nik: string | null;
  birth_date: string | null;
  address: string | null;
  position_id: string | null;
  location_id: string | null;
  pay_group_id: string | null;
  position_name: string | null;
  pay_frequency: string | null;
  daily_rate: string | null;
  hourly_rate: string | null;
};

type Sp = { signer?: string; signerTitle?: string; city?: string; nomor?: string; hari?: string; jam?: string; birthPlace?: string };

/**
 * Surat kontrak PKWT siap cetak (A4), mengikuti contoh kontrak dari HR (Des 2026).
 * Data karyawan diambil dari database saat dicetak; tidak ada data pribadi di kode.
 */
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Sp> }) {
  const session = await getServerSession();
  if (!session) redirect("/login");
  if (!checkPermission(session.user.role, "contracts", "read")) redirect("/employees");
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const sp = await searchParams;
  const sql = getDb();

  const rows = (await sql`
    SELECT c.id::text, c.sequence_no, c.start_date, c.end_date,
           s.name AS stage_name, s.duration_months,
           e.id::text AS employee_id, e.full_name, e.employee_number, e.nik, e.birth_date, e.address,
           e.position_id::text, e.location_id::text, e.pay_group_id::text, e.daily_rate, e.hourly_rate,
           p.name AS position_name, g.pay_frequency
    FROM employment_contracts c
    JOIN contract_stage_options s ON s.id = c.stage_option_id
    JOIN employees e ON e.id = c.employee_id
    LEFT JOIN positions p ON p.id = e.position_id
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
      AND sc.code NOT LIKE 'TQA%'
      AND esc.effective_from <= ${iso(c.end_date)}::date
      AND (esc.effective_until IS NULL OR esc.effective_until > ${iso(c.start_date)}::date)
    ORDER BY sc.id, esc.effective_from DESC, esc.id DESC
  `) as { name: string; code: string; component_type: string; amount: string }[];

  const payday = await resolveSetting(sql, "period.monthly_payday_day", iso(c.start_date), {
    employeeId: c.employee_id,
    positionId: c.position_id,
    locationId: c.location_id,
    payGroupId: c.pay_group_id,
  });
  const paydayNum = Number(payday.value) > 0 ? Number(payday.value) : null;

  let org: OrgProfile;
  try {
    org = await fromRoute<OrgProfile>(await getOrgProfile());
  } catch {
    org = fallbackOrg();
  }

  const sd = parts(c.start_date);
  const blank = "............................";
  const nomor = sp.nomor?.trim() || `${c.sequence_no}/PKWT/${c.employee_number ?? c.employee_id}/${ROMAN[(sd?.m ?? 1) - 1]}/${sd?.y ?? ""}`;
  const city = sp.city?.trim() || "Cimahi";
  const signer = sp.signer?.trim() || "";
  const signerTitle = sp.signerTitle?.trim() || "Human Resources";
  const hari = sp.hari?.trim() || blank;
  const jam = sp.jam?.trim() || blank;
  const birthPlace = sp.birthPlace?.trim() || "........";

  // Akhir kontrak di contoh ditulis "hingga N bulan ke depan" = awal + N bulan - 1 hari.
  const stored = iso(c.end_date);
  const endShown = stored === addMonths(c.start_date, c.duration_months) ? addDays(stored, -1) : stored;
  const monthly = c.pay_frequency !== "weekly";

  const fixed = comps.filter((k) => k.component_type === "earning_fixed");
  const perDay = comps.filter((k) => k.component_type === "earning_daily");
  const perHour = comps.filter((k) => k.component_type === "earning_hourly");
  if (!perDay.length && Number(c.daily_rate ?? 0) > 0) perDay.push({ name: "Upah harian", code: "", component_type: "earning_daily", amount: String(c.daily_rate) });
  if (!perHour.length && Number(c.hourly_rate ?? 0) > 0) perHour.push({ name: "Upah per jam", code: "", component_type: "earning_hourly", amount: String(c.hourly_rate) });
  const fixedTotal = fixed.reduce((a, k) => a + Number(k.amount), 0);

  const H = "mb-1 mt-4 text-center text-[12pt] font-bold uppercase leading-tight";
  const cell = "py-0.5 pr-2 align-top";
  const P = "my-1 text-justify";
  return (
    <div className="min-h-screen bg-gray-100 print:bg-white">
      <Suspense fallback={null}>
        <PrintToolbar />
      </Suspense>
      <article className="mx-auto my-6 w-[210mm] min-h-[297mm] bg-white p-[20mm] text-[11.5pt] leading-snug text-black shadow print:my-0 print:shadow-none">
        <h1 className="m-0 text-center text-[13pt] font-bold uppercase">Perjanjian Kerja Waktu Tertentu (PKWT)</h1>
        <p className="mb-4 mt-0 text-center">No. {nomor}</p>

        <p className={P}>
          Pada hari ini {sd ? HARI[sd.dow] : blank}, {tanggal(c.start_date)} telah dibuat dan disepakati perjanjian kerja antara:
        </p>
        <table className="my-1 ml-4">
          <tbody>
            <tr><td className={cell}>Nama</td><td className={cell}>:</td><td className={cell}>{signer || blank}</td></tr>
            <tr><td className={cell}>Jabatan</td><td className={cell}>:</td><td className={cell}>{signerTitle}</td></tr>
          </tbody>
        </table>
        <p className={P}>Dalam hal ini bertindak untuk dan sebagai perwakilan dari {org.nama}, yang selanjutnya disebut sebagai <b>PIHAK PERTAMA</b>.</p>
        <table className="my-1 ml-4">
          <tbody>
            <tr><td className={cell}>Nama</td><td className={cell}>:</td><td className={cell}>{c.full_name}</td></tr>
            <tr><td className={cell}>NIK</td><td className={cell}>:</td><td className={cell}>{c.nik || blank}</td></tr>
            <tr><td className={cell}>Tempat/Tgl Lahir</td><td className={cell}>:</td><td className={cell}>{birthPlace}, {c.birth_date ? tanggal(c.birth_date) : blank}</td></tr>
            <tr><td className={cell}>Alamat</td><td className={cell}>:</td><td className={cell}>{c.address || blank}</td></tr>
          </tbody>
        </table>
        <p className={P}>Dalam hal ini bertindak untuk dan atas nama diri sendiri, yang selanjutnya disebut sebagai <b>PIHAK KEDUA</b>.</p>
        <p className={P}>Kedua belah pihak sepakat untuk mengikatkan diri dalam Perjanjian Kerja Waktu Tertentu (PKWT) dengan ketentuan-ketentuan sebagai berikut:</p>

        <h2 className={H}>Pasal 1<br />Status Kontrak &amp; Jabatan</h2>
        <p className={P}>PIHAK PERTAMA menerima dan mempekerjakan PIHAK KEDUA dengan ketentuan:</p>
        <table className="my-1 ml-4">
          <tbody>
            <tr><td className={cell}>Status Kontrak</td><td className={cell}>:</td><td className={cell}>PKWT {c.duration_months} Bulan ({c.stage_name})</td></tr>
            <tr><td className={cell}>Jabatan / Posisi</td><td className={cell}>:</td><td className={cell}>{c.position_name || blank}</td></tr>
          </tbody>
        </table>

        <h2 className={H}>Pasal 2<br />Tugas, Tanggung Jawab, dan Ketentuan Kerja</h2>
        <ol className="my-1 list-decimal pl-6 text-justify">
          <li>PIHAK KEDUA bersedia menerima dan melaksanakan tugas serta tanggung jawab dengan sebaik-baiknya pada jabatan / posisi tersebut sesuai dengan dokumen Uraian Tugas (Job Description) yang diberikan serta tugas-tugas lainnya yang diberikan oleh PIHAK PERTAMA.</li>
          <li>PIHAK KEDUA bersedia tunduk dan melaksanakan seluruh ketentuan yang telah diatur melalui Peraturan Perusahaan, Tata Tertib Kerja, Standar Operasional Prosedur, Kebijakan Manajemen maupun bentuk aturan lainnya yang ditetapkan.</li>
          <li>PIHAK KEDUA wajib menyimpan dan menjaga kerahasiaan baik dokumen maupun informasi milik PIHAK PERTAMA dan tidak dibenarkan memberikan dokumen atau informasi yang diketahui baik secara lisan maupun tertulis kepada pihak lain.</li>
          <li>
            Waktu kerja PIHAK KEDUA adalah:
            <div className="ml-2">Hari Kerja: {hari} dengan jam kerja pukul {jam} WIB.</div>
            <div className="ml-2">Apabila PIHAK KEDUA mengambil hak istirahat di luar ketentuan yang telah ditetapkan oleh PIHAK PERTAMA maka PIHAK KEDUA wajib untuk mengkomunikasikan dengan PIHAK PERTAMA.</div>
          </li>
          <li>PIHAK KEDUA bersedia untuk bekerja di luar jam kerja (ayat 4) sesuai dengan kebutuhan perusahaan, terlebih untuk pekerjaan-pekerjaan yang bersifat mendesak dan penting.</li>
          <li>PIHAK KEDUA bertanggung jawab penuh terhadap peralatan kerja serta fasilitas kerja yang diberikan oleh PIHAK PERTAMA dan wajib menjaganya dengan sebaik mungkin.</li>
          <li>PIHAK KEDUA akan selalu menjaga nama baik perusahaan, pimpinan perusahaan serta rekan kerja selama menjabat pada posisi / jabatannya.</li>
        </ol>

        <h2 className={H}>Pasal 3<br />Pemutusan Hubungan Kerja</h2>
        <p className={P}>Selama Perjanjian Kerja Waktu Tertentu (PKWT) berlangsung PIHAK PERTAMA dapat memutuskan hubungan kerja dengan PIHAK KEDUA secara sepihak apabila ternyata:</p>
        <ol className="my-1 list-[lower-alpha] pl-6 text-justify">
          <li>PIHAK KEDUA melakukan pelanggaran dari ketentuan Pasal 2 Surat Perjanjian Kerja Waktu Tertentu (PKWT) ini setelah sebelumnya mendapat teguran dan peringatan secara patut sesuai dengan prosedur dan ketentuan perusahaan.</li>
          <li>PIHAK KEDUA tidak dapat menjalankan tugas, target atau sasaran kerja yang telah ditetapkan oleh PIHAK PERTAMA / disepakati kedua belah pihak.</li>
          <li>PIHAK KEDUA terlibat baik langsung maupun tidak langsung dalam tindak pencurian dan atau penggelapan harta/aset perusahaan maupun tindak kejahatan lainnya yang diancam dengan Hukum Pidana dan atau Hukum Perdata Republik Indonesia.</li>
          <li>PIHAK PERTAMA dalam hal ini perusahaan berada dalam situasi dan kondisi yang tidak memungkinkan lagi untuk mempekerjakan PIHAK KEDUA akibat memburuknya kinerja perusahaan.</li>
          <li>PIHAK KEDUA melakukan Wanprestasi.</li>
        </ol>

        <h2 className={H}>Pasal 4<br />Upah dan Penilaian Kerja</h2>
        <ol className="my-1 list-decimal pl-6 text-justify">
          <li>
            PIHAK KEDUA berhak atas upah/gaji dari pekerjaan yang dilakukannya dari PIHAK PERTAMA, dengan ketentuan sebagai berikut:
            {fixedTotal > 0 ? (
              <p className="my-1">
                Total upah sebesar {rupiah(fixedTotal)} ({terbilang(fixedTotal)} rupiah) {monthly ? "per bulan" : "per minggu"}
                {fixed.length > 1 || perDay.length || perHour.length ? " dengan pembagian sebagai berikut:" : "."}
              </p>
            ) : (
              <p className="my-1">Total upah sebesar {blank} {monthly ? "per bulan" : "per minggu"} dengan pembagian sebagai berikut:</p>
            )}
            <ul className="my-1 list-disc pl-6">
              {fixed.map((k) => (<li key={k.code || k.name}>{k.name} {rupiah(Number(k.amount))}</li>))}
              {perDay.map((k) => (<li key={k.code || k.name}>{k.name} {rupiah(Number(k.amount))} / hari</li>))}
              {perHour.map((k) => (<li key={k.code || k.name}>{k.name} {rupiah(Number(k.amount))} / jam</li>))}
              {!fixed.length && !perDay.length && !perHour.length ? <li>Gaji Pokok {blank}</li> : null}
            </ul>
          </li>
          <li>
            {monthly
              ? `Pembayaran upah dilakukan setiap tanggal ${paydayNum ?? blank} bulan berikutnya.`
              : "Pembayaran upah dilakukan setiap minggu."}
          </li>
          <li>PIHAK KEDUA berhak memperoleh fasilitas makan dan minum sebanyak 1 (satu) kali setiap hari kerja, yang pelaksanaannya mengacu pada kebijakan perusahaan yang berlaku.</li>
          <li>PIHAK PERTAMA berhak melakukan penilaian per bulan/kuartal/semester/tahunan kepada PIHAK KEDUA dan juga sebagai pertimbangan untuk memperpanjang/memutus kontrak kerja dengan PIHAK KEDUA.</li>
        </ol>

        <h2 className={H}>Pasal 5<br />Jangka Waktu dan Pengakhiran Kontrak</h2>
        <ol className="my-1 list-decimal pl-6 text-justify">
          <li>Surat Perjanjian Kerja ini berlaku sejak tanggal {tanggal(c.start_date)} hingga {c.duration_months} bulan ke depan yaitu {tanggal(endShown)}.</li>
          <li>
            Surat Perjanjian Kerja ini dapat dibatalkan dan atau menjadi tidak berlaku antara lain karena:
            <ol className="list-[lower-alpha] pl-6">
              <li>Jangka waktu yang diperjanjikan sebagaimana tersebut dalam ayat 1 telah berakhir.</li>
              <li>Dilakukannya pengunduran diri oleh PIHAK KEDUA secara baik-baik walaupun jangka waktu Surat Perjanjian Kerja Waktu Tertentu (PKWT) belum berakhir.</li>
              <li>Dilakukannya pemutusan hubungan kerja oleh PIHAK PERTAMA karena hal-hal sebagaimana diatur dalam Pasal 3 Surat Perjanjian Kerja Waktu Tertentu (PKWT) ini.</li>
            </ol>
          </li>
          <li>PIHAK KEDUA wajib mengembalikan seluruh sarana dan prasarana kerja milik PIHAK PERTAMA dalam keadaan baik serta menyelesaikan seluruh tugas dan tanggung jawab PIHAK KEDUA kepada PIHAK PERTAMA pada saat berakhirnya hubungan kerja.</li>
          <li>Apabila PIHAK KEDUA bermaksud mengundurkan diri, maka wajib memberitahukan secara tertulis kepada PIHAK PERTAMA sekurang-kurangnya 30 (tiga puluh) hari kalender sebelumnya.</li>
        </ol>

        <h2 className={H}>Pasal 6<br />Ketentuan, Penutup, dan Keabsahan</h2>
        <ol className="my-1 list-decimal pl-6 text-justify">
          <li>Surat Perjanjian Kerja Waktu Tertentu (PKWT) ini dibuat dan ditandatangani oleh kedua belah pihak tanpa ada pengaruh dan atau paksaan dari siapapun serta mengikat kedua belah pihak untuk mentaati dan melaksanakannya dengan penuh tanggung jawab.</li>
          <li>Apabila di kemudian hari pada Surat Perjanjian Kerja Waktu Tertentu (PKWT) ini ternyata masih terdapat hal-hal yang sekiranya bertentangan dengan peraturan lain yang berlaku dan atau perkembangan peraturan perusahaan, maka akan diadakan peninjauan dan penyesuaian atas persetujuan kedua belah pihak.</li>
          <li>Surat Perjanjian Kerja Waktu Tertentu (PKWT) ini dibuat dan ditandatangani oleh kedua belah pihak di {city} pada tanggal, bulan dan tahun seperti tersebut di atas serta memiliki kekuatan hukum dengan mengacu kepada hukum ketenagakerjaan yang berlaku.</li>
        </ol>

        <div className="mt-6 grid grid-cols-2 gap-8 text-center" style={{ breakInside: "avoid" }}>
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
          </div>
        </div>
      </article>
    </div>
  );
}
