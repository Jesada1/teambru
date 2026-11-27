import type { Lang } from "./i18n";

export type GuideSectionId =
  | "start"
  | "prompt"
  | "advanced"
  | "results"
  | "roles"
  | "faq";

export type GuideContent = {
  hero: { badge: string; title: string; subtitle: string; pipeline: string[] };
  nav: Record<GuideSectionId, string>;
  start: {
    title: string;
    intro: string;
    steps: Array<{ title: string; body: string }>;
  };
  prompt: {
    title: string;
    intro: string;
    copy: string;
    copied: string;
    groups: Array<{ label: string; lines: string[] }>;
    tips: string[];
  };
  advanced: {
    title: string;
    intro: string;
    items: Array<{ title: string; body: string }>;
  };
  results: {
    title: string;
    intro: string;
    items: Array<{ term: string; body: string }>;
    exportTitle: string;
    exportBody: string;
  };
  roles: {
    title: string;
    intro: string;
    passwordLabel: string;
    items: Array<{
      key: "admin" | "teacher" | "student";
      name: string;
      username: string;
      can: string[];
    }>;
  };
  faq: {
    title: string;
    items: Array<{ q: string; a: string }>;
  };
  footer: string;
};

const PASSWORD = "demo1234";

const th: GuideContent = {
  hero: {
    badge: "คู่มือการใช้งาน",
    title: "จัดตารางสอนใน 4 ขั้นตอน",
    subtitle:
      "พิมพ์ความต้องการเป็นภาษาคนให้ AI แปลงเป็นกฎ แล้วให้ CSP จัดตารางที่ไม่ชนกันให้อัตโนมัติ",
    pipeline: ["AI Prompt", "Plan → Act → Check", "CSP · Zero Conflicts"],
  },
  nav: {
    start: "เริ่มต้น",
    prompt: "AI Prompt",
    advanced: "ตั้งค่าขั้นสูง",
    results: "อ่านผลลัพธ์",
    roles: "สิทธิ์ผู้ใช้",
    faq: "คำถามที่พบบ่อย",
  },
  start: {
    title: "เริ่มต้นใช้งานอย่างรวดเร็ว",
    intro:
      "ทำตามลำดับนี้ ใช้เวลาไม่ถึงสองนาที ตัวอย่างทั้งคู่มือใช้โจทย์จำลองระดับจังหวัด: 5 ครู · ห้อง R101–R103 (ปฏิบัติการ) และ R201 (ทฤษฎี) · 8 คาบ/วัน · 4 กลุ่ม · 30 วิชา",
    steps: [
      {
        title: "เลือกสิทธิ์ผู้ใช้",
        body: "แถบด้านบนสุดสลับบทบาทได้ทันที — ใช้ “Admin” (ฝ่ายวิชาการ) เพื่ออัปโหลดและจัดตาราง",
      },
      {
        title: "นำเข้าข้อมูล",
        body: "ลากไฟล์ CSV / JSON / Excel / PDF มาวาง หรือกดปุ่มตัวอย่าง “โจทย์จำลองระดับจังหวัด (5 ครู)” ระบบตรวจข้อมูลและความเป็นไปได้ก่อนจัด และมีปุ่ม Auto-Fix ให้",
      },
      {
        title: "สั่ง AI ด้วยภาษาคน",
        body: "หลังโหลดข้อมูล หน้าจอจะเลื่อนมาที่ช่อง AI Prompt พิมพ์ข้อจำกัด เช่น ครูไม่ว่าง ล็อกวิชา หรือล็อกห้อง แล้วกด “ยืนยันและสร้างตารางสอน”",
      },
      {
        title: "ตรวจผลและส่งออก",
        body: "ดูตารางตามครู ห้อง หรือกลุ่มเรียน ตรวจว่าเป็น Zero Conflicts แล้วส่งออก PDF / Excel / ปฏิทิน (.ics)",
      },
    ],
  },
  prompt: {
    title: "เขียน AI Prompt ให้ได้ผล",
    intro:
      "พิมพ์ทีละบรรทัด หนึ่งบรรทัดต่อหนึ่งข้อจำกัด ระบบจะแสดงว่า “AI เข้าใจได้กี่ข้อ” ก่อนสร้างตาราง กดปุ่มคัดลอกเพื่อนำตัวอย่างไปปรับได้เลย",
    copy: "คัดลอก",
    copied: "คัดลอกแล้ว",
    groups: [
      {
        label: "ครู / ห้อง / กลุ่มไม่ว่าง",
        lines: [
          "ดร.สมชาย ใจดี ไม่ว่างวันจันทร์ เช้า",
          "อ.วิภาดา ศิริพร ไม่ว่างวันอังคาร บ่าย",
          "ห้อง R201 ไม่ว่างวันพุธ เช้า",
        ],
      },
      {
        label: "ล็อกวิชา เวลา และห้อง",
        lines: [
          "กฎหมายและจริยธรรมทางเทคโนโลยีสารสนเทศ ล็อกห้อง R201 เรียนวันศุกร์ เช้า",
          "การเรียนรู้ของเครื่องและการประยุกต์ ล็อกห้อง R101 เรียนวันพฤหัส บ่าย",
        ],
      },
    ],
    tips: [
      "ใช้ภาษาไทยจะแม่นที่สุด ระบุวัน (จันทร์–ศุกร์) และเวลาแบบ 08:00-12:00 หรือคำว่า เช้า / บ่าย",
      "ปุ่ม “โจทย์จำลองระดับจังหวัด (5 ครู)” โหลดข้อมูลทั้งชุดและสร้างตารางให้ทันที ไม่ต้องพิมพ์เอง",
      "ถ้าสองวิชาล็อกห้องเดียวกันในเวลาทับกัน จะจัดครบไม่ได้ ให้เปลี่ยนห้องหรือเวลา",
    ],
  },
  advanced: {
    title: "ตั้งค่าขั้นสูง (ฟอร์ม)",
    intro:
      "เหมาะเมื่อต้องการเลือกจากรายการแทนการพิมพ์ ฟอร์มจะรวมเป็นข้อความ Prompt ให้อัตโนมัติ — เปิดจากปุ่ม “ตั้งค่าขั้นสูง (ฟอร์ม)” ใต้ช่อง Prompt",
    items: [
      {
        title: "ครู / ห้อง / กลุ่มไม่ว่าง",
        body: "เลือกวันและช่วงเวลา (เช้า บ่าย ทั้งวัน หรือกำหนดเอง)",
      },
      {
        title: "ล็อกวิชา + ห้อง",
        body: "บังคับวิชาให้เรียนในช่วงเวลาที่กำหนด และเลือกห้องที่วิชานั้นสอนได้ ระบบเตือนสีแดงหากห้อง–เวลาทับกัน",
      },
      {
        title: "ห้องกิจกรรม / ห้องหลัก",
        body: "กันห้องไว้ให้กิจกรรม หรือกำหนดห้องหลักสำหรับวิชาทั่วไป",
      },
    ],
  },
  results: {
    title: "อ่านผลลัพธ์ให้เป็น",
    intro: "ตัวชี้วัดสำคัญที่ปรากฏบนแดชบอร์ด",
    items: [
      {
        term: "Zero Conflicts (0)",
        body: "ไม่มีการละเมิดเงื่อนไขแข็ง H1–H12 เช่น ครูสอนซ้อน ห้องชน กลุ่มเรียนซ้อน",
      },
      {
        term: "Completion %",
        body: "สัดส่วนคาบที่จัดได้เทียบกับที่ต้องจัดทั้งหมด เป้าหมายคือ 100%",
      },
      {
        term: "Seed",
        body: "ตัวเลขกำหนดผลการสุ่ม ใช้ seed เดิมได้ตารางเดิมทุกครั้ง (ตั้งค่าที่เมนูขั้นสูงด้านบน)",
      },
      {
        term: "Benchmark",
        body: "เปรียบเทียบ CSP กับ Naive Greedy ทั้งเวลา จำนวนข้อขัดแย้ง และ Fitness",
      },
    ],
    exportTitle: "ส่งออกเอกสาร",
    exportBody:
      "ปุ่มส่งออกอยู่บนแดชบอร์ด: PDF สำหรับพิมพ์ Excel (.xlsx) สำหรับแก้ไขต่อ และปฏิทิน (.ics) สำหรับนำเข้า Google / Apple Calendar",
  },
  roles: {
    title: "สิทธิ์ผู้ใช้ (บัญชีเดโม)",
    intro: "สลับบทบาทได้จากแถบด้านบนสุดโดยไม่ต้องล็อกอินใหม่",
    passwordLabel: "รหัสผ่าน",
    items: [
      {
        key: "admin",
        name: "ฝ่ายวิชาการ (Admin)",
        username: "admin_demo",
        can: [
          "อัปโหลดข้อมูลและสร้างตาราง",
          "สั่ง AI Agent / สลับคาบ / Benchmark",
          "ส่งออกทุกรูปแบบ",
        ],
      },
      {
        key: "teacher",
        name: "อาจารย์ (Teacher)",
        username: "teacher_demo",
        can: ["ดูตารางสอนรายบุคคล", "ปรับคาบไม่ว่างของตนเอง", "ส่งออกตาราง"],
      },
      {
        key: "student",
        name: "นักเรียน (Student)",
        username: "student_demo",
        can: ["ดูตารางเรียนรายกลุ่ม / รายบุคคล"],
      },
    ],
  },
  faq: {
    title: "คำถามที่พบบ่อย",
    items: [
      {
        q: "ทำไม Completion ไม่ถึง 100%?",
        a: "มักเกิดจากข้อจำกัดแน่นเกินไป เช่น ครูไม่ว่างมากจนคาบไม่พอ หรือล็อกห้อง–เวลาทับกัน ลองผ่อนข้อจำกัด เพิ่มห้อง หรือเปลี่ยนเวลาที่ล็อก แล้วสร้างตารางใหม่",
      },
      {
        q: "AI Prompt ทำงานอย่างไร ใช้ LLM จัดตารางเองหรือไม่?",
        a: "ไม่ใช่ ชั้นภาษา (AI Prompt / NL Agent) แปลงภาษาคนเป็นกฎที่ตรวจสอบได้ จากนั้น CSP Engine เป็นผู้จัดตารางและตรวจเงื่อนไขแข็ง ถ้าตรวจไม่ผ่านระบบย้อนกลับ (Rollback) ทันที — ตารางจึงไม่ผิดเงื่อนไขแม้คำสั่งกำกวม",
      },
      {
        q: "ไฟล์ต้องมีรูปแบบอย่างไร?",
        a: "รองรับ CSV, JSON, Excel (.xlsx) และ PDF ภาระงานสอน กดดาวน์โหลดไฟล์ตัวอย่างหรือเทมเพลต Excel / JSON ได้จากหน้านำเข้าข้อมูล ระบบจะแจ้งแถวที่ผิดและมีปุ่ม Auto-Fix",
      },
      {
        q: "ผลทำซ้ำได้ไหม?",
        a: "ได้ ตั้ง Seed เดิมและข้อมูลเดิม จะได้ตารางเดิมเสมอ เหมาะสำหรับการตรวจสอบโดยกรรมการ",
      },
      {
        q: "แก้ตารางหลังสร้างเสร็จได้หรือไม่?",
        a: "Admin สั่ง AI Agent ได้ เช่น “ครูสมชายลากิจคาบ 6” หรือสลับคาบด้วยมือ ระบบตรวจ 0 conflicts ก่อนยืนยัน ถ้าผิดจะย้อนกลับให้อัตโนมัติ",
      },
    ],
  },
  footer: "ต้องการความช่วยเหลือเพิ่มเติม? กดปุ่ม “คู่มือ” ได้ทุกเมื่อจากเมนู",
};

const en: GuideContent = {
  hero: {
    badge: "User guide",
    title: "Build a timetable in 4 steps",
    subtitle:
      "Type your needs in plain language, let AI turn them into rules, and let the CSP solver build a conflict-free timetable.",
    pipeline: ["AI Prompt", "Plan → Act → Check", "CSP · Zero Conflicts"],
  },
  nav: {
    start: "Quick start",
    prompt: "AI Prompt",
    advanced: "Advanced",
    results: "Reading results",
    roles: "Roles",
    faq: "FAQ",
  },
  start: {
    title: "Quick start",
    intro:
      "Follow these steps — under two minutes. Every example in this guide uses the provincial brief: 5 teachers · labs R101–R103 + theory R201 · 8 periods a day · 4 groups · 30 subjects.",
    steps: [
      {
        title: "Pick a role",
        body: "Use the bar at the very top to switch roles instantly. Choose “Admin” to upload data and generate schedules.",
      },
      {
        title: "Import data",
        body: "Drop a CSV / JSON / Excel / PDF file, or press “Provincial brief (5 teachers)”. Data and feasibility are checked, with one-click Auto-Fix.",
      },
      {
        title: "Instruct the AI",
        body: "After data loads, the page scrolls to the AI Prompt box. Type constraints such as teacher off, subject lock or room lock, then press “Confirm & Generate Schedule”.",
      },
      {
        title: "Review and export",
        body: "Browse by teacher, room or class group, confirm Zero Conflicts, then export PDF / Excel / calendar (.ics).",
      },
    ],
  },
  prompt: {
    title: "Writing an effective AI Prompt",
    intro:
      "Write one constraint per line. The app shows how many requirements the AI understood before generating. Copy any example below and adapt it.",
    copy: "Copy",
    copied: "Copied",
    groups: th.prompt.groups.map((g, i) => ({
      label: [
        "Teacher / room / group unavailable",
        "Lock subject, time and room",
        "Activity rooms and class groups",
      ][i]!,
      lines: g.lines,
    })),
    tips: [
      "Thai phrasing is recognised most reliably. Name the day (Mon–Fri) and use a range like 08:15-12:15, or morning / afternoon words.",
      "The “Provincial brief (5 teachers)” sample button loads the whole brief and generates the timetable in one click — no typing needed.",
      "Two subjects locked to the same room at overlapping times cannot both be placed — change the room or the time.",
    ],
  },
  advanced: {
    title: "Advanced settings (form)",
    intro:
      "Use the form when you prefer picking from lists over typing. It merges into the Prompt text automatically — open it from “Advanced settings (form)” under the Prompt box.",
    items: [
      {
        title: "Teacher / room / group unavailable",
        body: "Choose a day and a time window (morning, afternoon, all day, or custom).",
      },
      {
        title: "Subject lock + room",
        body: "Force a subject into a time window and pick the room it is taught in. A red warning appears if room and time overlap.",
      },
      {
        title: "Activity rooms / default room",
        body: "Reserve a room for activities, or set the default room for general subjects.",
      },
    ],
  },
  results: {
    title: "Reading the results",
    intro: "The key indicators shown on the dashboard.",
    items: [
      {
        term: "Zero Conflicts (0)",
        body: "No hard-constraint violations (H1–H12) — no double-booked teachers, rooms or class groups.",
      },
      {
        term: "Completion %",
        body: "Periods placed versus periods required. The target is 100%.",
      },
      {
        term: "Seed",
        body: "Fixes the randomness. The same seed and data always produce the same timetable (set in the top Advanced menu).",
      },
      {
        term: "Benchmark",
        body: "Compares CSP against Naive Greedy on time, conflicts and fitness.",
      },
    ],
    exportTitle: "Exporting",
    exportBody:
      "Export buttons live on the dashboard: PDF for printing, Excel (.xlsx) for editing, and calendar (.ics) for Google / Apple Calendar.",
  },
  roles: {
    title: "Roles (demo accounts)",
    intro: "Switch roles from the top bar — no re-login needed.",
    passwordLabel: "Password",
    items: [
      {
        key: "admin",
        name: "Academic Admin",
        username: "admin_demo",
        can: [
          "Upload data and generate schedules",
          "Run AI Agent / swap periods / Benchmark",
          "Export in every format",
        ],
      },
      {
        key: "teacher",
        name: "Teacher",
        username: "teacher_demo",
        can: [
          "View personal timetable",
          "Update own unavailable periods",
          "Export timetable",
        ],
      },
      {
        key: "student",
        name: "Student",
        username: "student_demo",
        can: ["View class-group / personal timetable"],
      },
    ],
  },
  faq: {
    title: "Frequently asked questions",
    items: [
      {
        q: "Why is Completion below 100%?",
        a: "Usually the constraints are too tight — for example teachers unavailable for too many periods, or room-and-time locks that overlap. Loosen constraints, add rooms or change locked times, then generate again.",
      },
      {
        q: "How does the AI Prompt work — does an LLM build the timetable?",
        a: "No. The language layer (AI Prompt / NL Agent) turns plain language into verifiable rules. The CSP engine builds the timetable and checks hard constraints; if a check fails the system rolls back immediately — so the result never violates the rules, even for ambiguous input.",
      },
      {
        q: "What file formats are supported?",
        a: "CSV, JSON, Excel (.xlsx) and teaching-load PDF. Download sample files or the Excel / JSON template from the import page. Invalid rows are flagged, with an Auto-Fix button.",
      },
      {
        q: "Are results reproducible?",
        a: "Yes. The same Seed and data always produce the same timetable — handy for judges verifying results.",
      },
      {
        q: "Can I edit the timetable after it is generated?",
        a: "Admins can instruct the AI Agent, e.g. “Teacher Somchai on leave period 6”, or swap periods manually. 0 conflicts is verified before commit; otherwise the change is rolled back automatically.",
      },
    ],
  },
  footer: "Need help again? Press “Guide” any time from the menu.",
};

export const GUIDE_PASSWORD = PASSWORD;

export function getGuideContent(lang: Lang): GuideContent {
  return lang === "en" ? en : th;
}
