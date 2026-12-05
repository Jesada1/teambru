import type { Lang } from "./i18n";

export type AboutBentoCard = {
  label: string;
  title: string;
  body: string;
};

export type AboutTechGroup = {
  label: string;
  title: string;
  items: string[];
};

export type AboutCompareRow = {
  aspect: string;
  legacy: string;
  ai: string;
};

export type AboutContent = {
  eyebrow: string;
  heroTitle: string;
  heroBody: string;
  scrollHint: string;
  purposeTitle: string;
  purposeBody: string;
  purposeCards: AboutBentoCard[];
  techTitle: string;
  techBody: string;
  techGroups: AboutTechGroup[];
  engineTitle: string;
  engineBody: string;
  engineSteps: AboutBentoCard[];
  compareTitle: string;
  compareBody: string;
  compareLegacyLabel: string;
  compareAiLabel: string;
  compareRows: AboutCompareRow[];
  futureTitle: string;
  futureBody: string;
  futureItems: AboutBentoCard[];
  ctaTitle: string;
  ctaBody: string;
  ctaApp: string;
  ctaGuide: string;
};

const th: AboutContent = {
  eyebrow: "เกี่ยวกับโปรเจกต์",
  heroTitle: "ทำไมต้องมีระบบจัดตารางสอนด้วย AI",
  heroBody:
    "ทีม teamBRU พัฒนาระบบนี้เพื่อลดภาระการจัดตารางมือ ลดข้อผิดพลาด และให้ฝ่ายวิชาการทดลองข้อจำกัดได้เร็วขึ้น ด้วย Hybrid AI Prompt คู่กับตัวแก้ปัญหา CSP",
  scrollHint: "เลื่อนลงเพื่อดูรายละเอียด",
  purposeTitle: "พัฒนาเพื่ออะไร",
  purposeBody:
    "โจทย์หลักคือการจัดตารางสอนให้ครู ห้อง และกลุ่มเรียนไม่ชนกัน ภายใต้ข้อจำกัดจริงของวิทยาลัย พร้อมรองรับคำสั่งภาษาธรรมชาติและแสดงผลแบบฟอร์มตารางวิทยาลัย",
  purposeCards: [
    {
      label: "SPEED",
      title: "ลดเวลาจัดตาราง",
      body: "จากหลายชั่วโมงเหลือไม่กี่วินาทีถึงไม่กี่สิบวินาทีต่อรอบ ทำให้ทดลองหลายทางเลือกได้จริง",
    },
    {
      label: "HARD RULES",
      title: "เงื่อนไขแข็ง H1–H12",
      body: "กันครู ห้อง และกลุ่มเรียนชนกันตั้งแต่ขั้นตอนค้นหา ไม่ใช่แค่สวยบนจอ",
    },
    {
      label: "DEMO ROLES",
      title: "ทดลอง 3 บทบาท",
      body: "Admin / ครู / นักเรียน สลับสิทธิ์ได้ทันทีสำหรับกรรมการและผู้ใช้งานจริง",
    },
    {
      label: "COLLEGE FORM",
      title: "ตารางแบบฟอร์มวิทยาลัย",
      body: "แสดงและส่งออกแนวนอนตรงกับเอกสารตารางสอน ใช้งานต่อได้ทันที",
    },
  ],
  techTitle: "ภาษาและเทคโนโลยีที่ใช้พัฒนา",
  techBody:
    "ระบบรวมส่วนติดต่อผู้ใช้ ตัวแก้ปัญหา และชั้นข้อมูลไว้ในสแตกเดียวที่รันออฟไลน์ได้",
  techGroups: [
    {
      label: "FRONTEND",
      title: "UI & Interaction",
      items: ["Next.js 14 (Pages Router)", "React 18", "TypeScript", "Tailwind CSS"],
    },
    {
      label: "SOLVER",
      title: "AI & CSP Layer",
      items: ["CSP Backtracking (MRV)", "Soft fitness S1–S4", "NL Prompt → กฎ", "Web Worker"],
    },
    {
      label: "INTAKE",
      title: "Data Pipeline",
      items: ["CSV / JSON / Excel", "PDF (pdfjs + OCR)", "Zod validation", "Mock scenarios"],
    },
    {
      label: "PLATFORM",
      title: "Deploy & Database",
      items: ["Vercel", "Docker Compose", "PostgreSQL", "Prisma 7"],
    },
  ],
  engineTitle: "การทำงานของ Prompt AI และ CSP",
  engineBody:
    "ระบบไม่ได้ใช้ LLM แทนการจัดตาราง แต่ใช้เลเยอร์ภาษาเพื่อแปลงความตั้งใจเป็นข้อจำกัด แล้วส่งเข้า CSP ให้ค้นหาตารางที่ผ่านกฎแข็ง",
  engineSteps: [
    {
      label: "PROMPT",
      title: "Prompt / ฟอร์ม",
      body: "ผู้ใช้พิมพ์คำสั่งหรือตั้งค่าขั้นสูง เช่น ครูไม่ว่าง ล็อกห้อง หรือล็อกเวลา",
    },
    {
      label: "PLAN",
      title: "แปลงเป็นกฎ",
      body: "เลเยอร์ภาษาแปลงข้อความเป็นโครงสร้างข้อจำกัดที่ตรวจได้ก่อนส่งเข้าตัวแก้ปัญหา",
    },
    {
      label: "ACT",
      title: "CSP จัดตาราง",
      body: "ขยายคาบ เรียงแบบ MRV แล้ว backtracking ภายใต้เงื่อนไขแข็ง H1–H12",
    },
    {
      label: "CHECK",
      title: "ตรวจและรายงาน",
      body: "นับ hard conflicts, soft penalty, completion แล้วแสดงตารางแนวนอน / ส่งออก",
    },
  ],
  compareTitle: "ตารางสอนแบบเก่า vs จัดอัตโนมัติด้วย AI",
  compareBody:
    "เปรียบเทียบจุดที่ระบบช่วยได้จริงเมื่อเทียบกับการจัดด้วยมือหรือสเปรดชีตอย่างเดียว",
  compareLegacyLabel: "แบบเก่า",
  compareAiLabel: "ระบบเรา · AI + CSP",
  compareRows: [
    {
      aspect: "เวลาที่ใช้จัด",
      legacy: "หลายชั่วโมงถึงหลายวัน",
      ai: "วินาทีถึงไม่กี่สิบวินาทีต่อรอบ",
    },
    {
      aspect: "การชนของครู/ห้อง/กลุ่ม",
      legacy: "ตรวจทีหลัง แก้ทีละจุด",
      ai: "กันด้วยเงื่อนไขแข็งตั้งแต่ค้นหา",
    },
    {
      aspect: "การเพิ่มข้อจำกัดใหม่",
      legacy: "แก้ไฟล์ใหม่เกือบทั้งชุด",
      ai: "ใส่ Prompt / ฟอร์มแล้วรันใหม่",
    },
    {
      aspect: "รายงานและส่งออก",
      legacy: "จัดฟอร์มมือซ้ำทุกครั้ง",
      ai: "ตารางแนวนอน + Excel/PDF/CSV",
    },
    {
      aspect: "ทดลองหลายทางเลือก",
      legacy: "ทำซ้ำยาก",
      ai: "เปลี่ยน seed / ชุดข้อมูลได้ทันที",
    },
  ],
  futureTitle: "แนวทางพัฒนาต่อ",
  futureBody:
    "โฟกัสสิ่งที่ต่อยอดได้จริงหลังเวทีจังหวัด โดยไม่ทำให้ระบบหลักใช้งานยากขึ้น",
  futureItems: [
    {
      label: "CLOUD",
      title: "ฐานข้อมูลบนคลาวด์",
      body: "เชื่อม PostgreSQL กับ Vercel เพื่อให้กรรมการดูผลที่บันทึกได้บนเว็บสด",
    },
    {
      label: "SOFT RULES",
      title: "Soft constraints ให้ครบโจทย์",
      body: "กระจายชั่วโมงรายวัน รูปแบบวิชาปฏิบัติ 3+2/3+3 และลด gap ของครู/ห้อง",
    },
    {
      label: "ACCOUNTS",
      title: "บัญชีผู้ใช้จริง",
      body: "ขยายจาก demo login สู่สิทธิ์รายบุคคลและการเก็บประวัติการรัน",
    },
    {
      label: "AUDIT",
      title: "รายงานเปรียบเทียบรอบรัน",
      body: "เก็บหลาย seed แล้วเทียบ completion / conflicts ให้เลือกทางที่ดีที่สุด",
    },
  ],
  ctaTitle: "พร้อมทดลองระบบ",
  ctaBody: "กลับไปหน้าหลัก",
  ctaApp: "เข้าสู่ระบบจัดตาราง",
  ctaGuide: "เปิดคู่มือ",
};

const en: AboutContent = {
  eyebrow: "About the project",
  heroTitle: "Why build an AI timetable system",
  heroBody:
    "teamBRU built this to cut manual scheduling effort, reduce conflicts, and let academic staff test constraints quickly — using a Hybrid AI Prompt layer with a CSP solver.",
  scrollHint: "Scroll to explore",
  purposeTitle: "What we set out to solve",
  purposeBody:
    "The core job is a usable weekly timetable where teachers, rooms, and class groups never overlap under real college constraints — plus natural-language rules and a college-form export layout.",
  purposeCards: [
    {
      label: "SPEED",
      title: "Faster drafting",
      body: "Cut scheduling from hours down to seconds or tens of seconds so alternatives are actually testable.",
    },
    {
      label: "HARD RULES",
      title: "H1–H12 enforcement",
      body: "Block teacher, room, and group clashes during search — not only after the fact.",
    },
    {
      label: "DEMO ROLES",
      title: "Three live roles",
      body: "Admin / Teacher / Student permissions for judges and walkthroughs without real accounts.",
    },
    {
      label: "COLLEGE FORM",
      title: "College-style grid",
      body: "Horizontal on-screen timetable and exports that match formal teacher forms.",
    },
  ],
  techTitle: "Languages & stack",
  techBody:
    "One offline-capable stack covering UI, solver, intake, and persistence.",
  techGroups: [
    {
      label: "FRONTEND",
      title: "UI & Interaction",
      items: ["Next.js 14 (Pages Router)", "React 18", "TypeScript", "Tailwind CSS"],
    },
    {
      label: "SOLVER",
      title: "AI & CSP Layer",
      items: ["CSP Backtracking (MRV)", "Soft fitness S1–S4", "NL Prompt → rules", "Web Worker"],
    },
    {
      label: "INTAKE",
      title: "Data Pipeline",
      items: ["CSV / JSON / Excel", "PDF (pdfjs + OCR)", "Zod validation", "Mock scenarios"],
    },
    {
      label: "PLATFORM",
      title: "Deploy & Database",
      items: ["Vercel", "Docker Compose", "PostgreSQL", "Prisma 7"],
    },
  ],
  engineTitle: "How Prompt AI and CSP work together",
  engineBody:
    "An LLM-style prompt layer does not place lessons by itself. It turns intent into constraints; the CSP engine searches for a timetable that satisfies hard rules.",
  engineSteps: [
    {
      label: "PROMPT",
      title: "Prompt / form",
      body: "Users type commands or set advanced locks — teacher unavailability, room locks, fixed slots.",
    },
    {
      label: "PLAN",
      title: "Rules mapping",
      body: "The language layer maps text into structured, checkable constraints before solving.",
    },
    {
      label: "ACT",
      title: "CSP solve",
      body: "Demands expand, MRV ordering, and backtracking under hard constraints H1–H12.",
    },
    {
      label: "CHECK",
      title: "Check & report",
      body: "Hard conflicts, soft penalty, and completion feed the horizontal grid and exports.",
    },
  ],
  compareTitle: "Manual scheduling vs AI automation",
  compareBody:
    "Where the system actually helps compared with hand-built or spreadsheet-only workflows.",
  compareLegacyLabel: "Legacy",
  compareAiLabel: "Our system · AI + CSP",
  compareRows: [
    {
      aspect: "Time to produce a draft",
      legacy: "Hours to days",
      ai: "Seconds to tens of seconds per run",
    },
    {
      aspect: "Teacher / room / group clashes",
      legacy: "Found late, fixed one by one",
      ai: "Blocked by hard constraints during search",
    },
    {
      aspect: "Adding new constraints",
      legacy: "Rebuild almost the whole sheet",
      ai: "Prompt / form, then re-solve",
    },
    {
      aspect: "Reporting & export",
      legacy: "Reformat by hand every time",
      ai: "Horizontal grid + Excel/PDF/CSV",
    },
    {
      aspect: "Trying alternatives",
      legacy: "Hard to repeat",
      ai: "Swap seeds / datasets instantly",
    },
  ],
  futureTitle: "What we want to build next",
  futureBody:
    "Practical follow-ups after the provincial stage — without making the core flow harder to demo.",
  futureItems: [
    {
      label: "CLOUD",
      title: "Cloud database",
      body: "Wire PostgreSQL to Vercel so saved runs are visible on the live site.",
    },
    {
      label: "SOFT RULES",
      title: "Full soft-constraint alignment",
      body: "Daily balance, lab splits like 3+2 / 3+3, and teacher/room gap reduction.",
    },
    {
      label: "ACCOUNTS",
      title: "Real accounts",
      body: "Grow demo login into per-user permissions and run history.",
    },
    {
      label: "AUDIT",
      title: "Multi-run comparison",
      body: "Keep several seeds and compare completion / conflicts to pick the best draft.",
    },
  ],
  ctaTitle: "Ready to try the system",
  ctaBody: "Back to home",
  ctaApp: "Open the timetable app",
  ctaGuide: "Open the guide",
};

export function getAboutContent(lang: Lang): AboutContent {
  return lang === "th" ? th : en;
}
