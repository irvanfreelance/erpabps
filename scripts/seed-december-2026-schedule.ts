import { neon } from "@neondatabase/serverless";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config();

type ShiftCode = "1" | "2" | "off" | "09:00-19:00";

interface EmployeeSchedule {
  employeeId: number;
  name: string;
  isMale: boolean;
  /** 31 entries for 2026-12-01 .. 2026-12-31 */
  days: ShiftCode[];
}

const SCHEDULES: EmployeeSchedule[] = [
  {
    employeeId: 2,
    name: "Muhammad Nasir Abdul Hakim",
    isMale: true,
    days: [
      "1", "off", "1", "1", "1", "09:00-19:00",
      "2", "2", "off", "2", "2", "2", "09:00-19:00",
      "2", "2", "1", "1", "off", "2", "2",
      "2", "off", "2", "2", "2", "2", "09:00-19:00",
      "2", "2", "2", "2",
    ],
  },
  {
    employeeId: 1,
    name: "vanesa rizki amalia",
    isMale: false,
    days: [
      "off", "1", "1", "2", "2", "2",
      "2", "2", "off", "2", "2", "2", "2",
      "2", "2", "off", "1", "1", "2", "1",
      "2", "off", "2", "2", "1", "1", "1",
      "off", "1", "1", "1",
    ],
  },
  {
    employeeId: 10,
    name: "airi febriyaanti",
    isMale: false,
    days: [
      "1", "1", "2", "1", "2", "2",
      "off", "1", "1", "2", "2", "1", "1",
      "1", "off", "1", "2", "2", "2", "2",
      "2", "2", "2", "off", "1", "1", "1",
      "1", "off", "2", "2",
    ],
  },
  {
    employeeId: 9,
    name: "REFA MEISYA",
    isMale: false,
    days: [
      "2", "2", "off", "1", "1", "1",
      "1", "2", "2", "2", "off", "2", "2",
      "1", "2", "2", "2", "2", "2", "off",
      "1", "1", "1", "1", "off", "2", "2",
      "2", "2", "2", "off",
    ],
  },
  {
    employeeId: 4,
    name: "iman budiman",
    isMale: true,
    days: [
      "2", "off", "1", "1", "1", "1",
      "2", "2", "2", "off", "1", "1", "1",
      "1", "1", "2", "2", "2", "off", "1",
      "1", "2", "2", "2", "2", "off", "2",
      "2", "2", "2", "2",
    ],
  },
  {
    employeeId: 3,
    name: "mohammad rafly",
    isMale: true,
    days: [
      "2", "2", "2", "off", "2", "2",
      "2", "off", "1", "1", "1", "1", "1",
      "off", "2", "2", "2", "2", "2", "2",
      "2", "2", "off", "1", "1", "1", "1",
      "off", "1", "1", "2",
    ],
  },
  {
    employeeId: 12,
    name: "M iqbal k",
    isMale: true,
    days: [
      "2", "2", "2", "2", "off", "1",
      "1", "1", "2", "off", "1", "1", "1",
      "1", "2", "2", "off", "1", "1", "1",
      "1", "2", "2", "2", "2", "2", "off",
      "1", "1", "off", "1",
    ],
  },
  {
    employeeId: 8,
    name: "reyhaan. Auriel al fahrezi",
    isMale: true,
    days: [
      "1", "2", "off", "2", "2", "2",
      "2", "2", "2", "2", "2", "off", "2",
      "2", "off", "1", "1", "1", "1", "2",
      "off", "1", "1", "2", "2", "2", "2",
      "2", "off", "1", "1",
    ],
  },
  {
    employeeId: 5,
    name: "YULI HERMAWATI",
    isMale: false,
    days: [
      "1", "1", "2", "2", "2", "2",
      "off", "1", "1", "1", "1", "2", "2",
      "off", "1", "1", "1", "1", "1", "1",
      "1", "2", "off", "2", "2", "2", "2",
      "2", "2", "off", "2",
    ],
  },
  {
    employeeId: 11,
    name: "herni lestari",
    isMale: false,
    days: [
      "off", "1", "1", "1", "2", "2",
      "2", "off", "1", "1", "1", "1", "1",
      "2", "2", "off", "2", "2", "2", "2",
      "2", "2", "2", "off", "1", "1", "1",
      "1", "1", "1", "off",
    ],
  },
  {
    employeeId: 6,
    name: "hesti",
    isMale: false,
    days: [
      "2", "2", "2", "off", "1", "1",
      "1", "2", "2", "2", "2", "2", "off",
      "1", "2", "2", "off", "1", "1", "2",
      "off", "1", "1", "1", "1", "1", "1",
      "2", "off", "2", "2",
    ],
  },
];

const FRIDAY_DAYS = new Set([4, 11, 18, 25]);

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set");
  }
  const sql = neon(process.env.DATABASE_URL);

  const [adminUser] = await sql`SELECT id FROM users ORDER BY id ASC LIMIT 1`;
  if (!adminUser) {
    throw new Error("No user found in users table for assigned_by");
  }
  const assignedBy = Number(adminUser.id);

  const tmpls = await sql`SELECT id, code FROM shift_templates WHERE code IN ('P1', 'P2', 'OFF', 'CUSTOM')`;
  const tmplMap = new Map<string, number>();
  for (const t of tmpls) {
    tmplMap.set(String(t.code), Number(t.id));
  }

  for (const code of ["P1", "P2", "OFF", "CUSTOM"]) {
    if (!tmplMap.has(code)) {
      throw new Error(`Missing shift_template with code ${code}`);
    }
  }

  let upserted = 0;

  for (const emp of SCHEDULES) {
    if (emp.days.length !== 31) {
      throw new Error(`Employee ${emp.name} has ${emp.days.length} days, expected 31`);
    }

    for (let i = 0; i < 31; i++) {
      const dayNum = i + 1;
      const workDate = `2026-12-${String(dayNum).padStart(2, "0")}`;
      const code = emp.days[i];

      let shiftTemplateId: number;
      let dayStatus = "work";
      let startTime: string;
      let endTime: string;
      let notes: string | null = null;

      if (code === "1") {
        shiftTemplateId = tmplMap.get("P1")!;
        startTime = "06:00:00";
        endTime = "16:00:00";
      } else if (code === "2") {
        shiftTemplateId = tmplMap.get("P2")!;
        const isFridayMale = emp.isMale && FRIDAY_DAYS.has(dayNum);
        startTime = isFridayMale ? "11:00:00" : "11:30:00";
        endTime = "21:30:00";
        if (isFridayMale) {
          notes = "Khusus hari Jumat cowo shift 2 absen jam 11.00";
        }
      } else if (code === "09:00-19:00") {
        shiftTemplateId = tmplMap.get("CUSTOM")!;
        startTime = "09:00:00";
        endTime = "19:00:00";
        notes = "Jam khusus Minggu (09.00-19.00)";
      } else {
        shiftTemplateId = tmplMap.get("OFF")!;
        dayStatus = "off";
        startTime = "00:00:00";
        endTime = "00:00:00";
      }

      await sql`
        INSERT INTO shift_assignments (
          employee_id,
          shift_template_id,
          work_date,
          day_status,
          is_backup,
          assigned_by,
          start_time,
          end_time,
          notes
        ) VALUES (
          ${emp.employeeId},
          ${shiftTemplateId},
          ${workDate}::date,
          ${dayStatus},
          FALSE,
          ${assignedBy},
          ${startTime}::time,
          ${endTime}::time,
          ${notes}
        )
        ON CONFLICT (employee_id, work_date) DO UPDATE SET
          shift_template_id = EXCLUDED.shift_template_id,
          day_status        = EXCLUDED.day_status,
          start_time        = EXCLUDED.start_time,
          end_time          = EXCLUDED.end_time,
          notes             = EXCLUDED.notes,
          updated_at        = now()
      `;
      upserted++;
    }
  }

  console.log(`✓ Upserted ${upserted} shift_assignments for December 2026 (${SCHEDULES.length} employees x 31 days).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
