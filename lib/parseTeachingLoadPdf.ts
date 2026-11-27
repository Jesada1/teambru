/**
 * Parse a teaching-load PDF (text layer or scanned image) into upload entity rows.
 * Supports several teachers per PDF (one "ลำดับ รหัส ชื่อวิชา ท ป น ช กลุ่ม จำนวนคน"
 * table per teacher) plus the optional contest-brief page (rooms, capacities,
 * teacher/group unavailability, Home Room / activity windows).
 * Browser-only — uses pdfjs-dist + optional tesseract OCR.
 */

export type TeachingLoadParseMeta = {
  source: "text" | "ocr";
  pageCount: number;
  /** All teacher names, comma-separated (kept for the existing toast) */
  teacherName: string | null;
  teacherNames: string[];
  subjectCount: number;
};

type ParsedSubjectLine = {
  code: string;
  name: string;
  theory: number;
  practice: number;
  credit: number;
  hours: number;
  groupRaw: string;
  /** Student count from the "จำนวนคน" column (single groups only) */
  count?: number;
};

type TeacherBlock = { name: string; subjects: ParsedSubjectLine[] };

type BriefContext = {
  rooms: Array<{ name: string; capacity: number }>;
  projectRoom: string | null;
  /** keyed by teacher first name (no title, no spaces) */
  teacherUnavailable: Map<string, string[]>;
  /** keyed by group name e.g. สทลส.11 */
  groupUnavailable: Map<string, string[]>;
  homeRoomSlots: string[];
  activitySlots: string[];
};

function normalizeWhitespace(text: string): string {
  return text
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\r\n/g, "\n")
    .trim();
}

function slugId(prefix: string, value: string): string {
  const base = value
    .normalize("NFKD")
    .replace(/[^\w\u0E00-\u0E7F-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  return `${prefix}_${base || "X"}`;
}

function extractTeacherName(text: string): string | null {
  const patterns = [
    /(?:ชื่อ[:\s-]*|อาจารย์[:\s-]*)?(นางสาว|นาง|นาย)\s*([ก-๙A-Za-z\.]+)(?:\s+| {1,})([ก-๙A-Za-z\.]+)/,
    /(นางสาว|นาง|นาย)\s*([ก-๙]+)\s+([ก-๙]+)/,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      return normalizeWhitespace(`${m[1]}${m[2]} ${m[3]}`);
    }
  }
  return null;
}

const GROUP_RE_SRC = "สทลส\\.?\\s*\\d+(?:\\s*[-–]\\s*\\d+)?";

/**
 * Home Room rows have no #####-#### code — only a name + ช hours
 * e.g. "Home Room 1 สทลส.21-22 32" before the รวม totals.
 */
function extractHomeRoomLine(
  blob: string,
  defaultGroup: string
): ParsedSubjectLine | null {
  // New sheets: "Home Room 1 สทลส. 21 - 22 32"
  const withGroup = blob.match(
    new RegExp(`Home\\s*Room\\s+(\\d{1,2})\\s+(${GROUP_RE_SRC})(?:\\s+(\\d{1,3}))?`, "i")
  );
  if (withGroup) {
    const hours = Number(withGroup[1]);
    if (Number.isFinite(hours) && hours > 0) {
      return {
        code: "",
        name: "Home Room",
        theory: 0,
        practice: 0,
        credit: 0,
        hours,
        groupRaw: withGroup[2]!.replace(/\s+/g, ""),
      };
    }
  }

  const match = blob.match(
    /Home\s*Room\s+(?:(\d{1,2})\s+(\d{1,2})\s+(\d{1,2})\s+)?(\d{1,2})(?:\s+\d{1,2})?(?=\s+รวม|\s*$)/i
  );
  if (!match) {
    // Fallback: "Home Room 1" anywhere before รวม
    const simple = blob.match(/Home\s*Room\s+(\d{1,2})\b/i);
    if (!simple) return null;
    const hours = Number(simple[1]);
    if (!Number.isFinite(hours) || hours <= 0) return null;
    return {
      // No official subject code on the sheet — leave blank
      code: "",
      name: "Home Room",
      theory: 0,
      practice: 0,
      credit: 0,
      hours,
      groupRaw: defaultGroup,
    };
  }

  const hours = Number(match[4]);
  if (!Number.isFinite(hours) || hours <= 0) return null;
  return {
    // No official subject code on the sheet — leave blank
    code: "",
    name: "Home Room",
    theory: match[1] ? Number(match[1]) : 0,
    practice: match[2] ? Number(match[2]) : 0,
    credit: match[3] ? Number(match[3]) : 0,
    hours,
    groupRaw: defaultGroup,
  };
}

/**
 * Parse subject rows from teaching-load PDF text.
 * Supports sheets WITH or WITHOUT a group column (กลุ่ม may be filled on the web later),
 * and sheets with a trailing "จำนวนคน" column.
 * PDF text is often one long line — split by subject codes #####-####.
 * Also picks up Home Room rows that have no subject code.
 */
function extractSubjectLines(text: string): ParsedSubjectLine[] {
  const blob = normalizeWhitespace(text.replace(/\n+/g, " "));
  const out: ParsedSubjectLine[] = [];
  const seen = new Set<string>();
  const codeRe = /\d{5}\s*-\s*\d{4}/g;
  const codeMatches = [...blob.matchAll(codeRe)];
  let defaultGroup = "รอระบุกลุ่ม";
  const hasCountColumn = /จำนวนคน/.test(blob);
  const groupWithCountRe = new RegExp(
    `(${GROUP_RE_SRC})\\s+(\\d{1,3})(?:\\s+\\d{1,2})?\\s*$`,
    "i"
  );

  for (let i = 0; i < codeMatches.length; i += 1) {
    const rawCode = codeMatches[i]![0]!;
    const code = rawCode.replace(/\s+/g, "");

    const start = (codeMatches[i]!.index ?? 0) + rawCode.length;
    const end =
      i + 1 < codeMatches.length
        ? (codeMatches[i + 1]!.index as number)
        : blob.length;
    let chunk = blob.slice(start, end).trim();
    // PDF text is often one long line: "... ท ป น ช  <nextSeq>  <nextCode> ..."
    // Strip totals / Home Room from the coded-subject chunk (Home Room extracted separately)
    chunk = chunk
      // NB: \b never matches between Thai letters/spaces, so use explicit lookahead
      .replace(/\s+รวม(?=\s|\d|$).*$/i, "")
      .replace(/\s+Home\s*Room\b.*$/i, "")
      .replace(/\s+รายวิชา(?=\s|$).*$/i, "")
      .trim();
    if (!chunk) continue;

    let groupRaw = "";
    let count: number | undefined;
    // Group may be followed by the student count and/or the next row's sequence number
    const countMatch = hasCountColumn ? chunk.match(groupWithCountRe) : null;
    if (countMatch) {
      groupRaw = countMatch[1]!.replace(/\s+/g, "");
      if (!/[-–]/.test(groupRaw)) count = Number(countMatch[2]);
      chunk = chunk.slice(0, countMatch.index).trim();
      defaultGroup = groupRaw;
    } else {
      const groupMatch = chunk.match(
        /(สทลส\.?\s*[\d\-]+)\s*(?:\d{1,2})?\s*$/i
      );
      if (groupMatch) {
        groupRaw = groupMatch[1]!.replace(/\s+/g, "");
        chunk = chunk.slice(0, groupMatch.index).trim();
        defaultGroup = groupRaw;
      }
    }

    const key = `${code}|${groupRaw}`;
    if (seen.has(key)) continue;

    // Last 4 numbers = ท ป น ช. PDF lines often append the next row's
    // sequence number after ช — try "4 + trailing seq" first, then plain 4.
    let nums = chunk.match(
      /(\d{1,2})\s+(\d{1,2})\s+(\d{1,2})\s+(\d{1,2})\s+\d{1,2}\s*$/
    );
    if (!nums || Number(nums[4]) <= 0) {
      nums = chunk.match(
        /(\d{1,2})\s+(\d{1,2})\s+(\d{1,2})\s+(\d{1,2})\s*$/
      );
    }
    if (!nums || nums.index == null) continue;

    const theory = Number(nums[1]);
    const practice = Number(nums[2]);
    const credit = Number(nums[3]);
    const hours = Number(nums[4]);
    const name = normalizeWhitespace(chunk.slice(0, nums.index)).replace(
      /\s+-\s+/g,
      "-"
    );
    if (!name || /home\s*room/i.test(name)) continue;
    if (!Number.isFinite(hours) || hours <= 0) continue;

    seen.add(key);
    out.push({
      code,
      name,
      theory: theory || 0,
      practice: practice || 0,
      credit: credit || 0,
      hours,
      // Placeholder — user assigns real class groups on the web
      groupRaw: groupRaw || "รอระบุกลุ่ม",
      count,
    });
  }

  const homeRoom = extractHomeRoomLine(blob, defaultGroup);
  if (
    homeRoom &&
    !out.some((s) => /home\s*room/i.test(s.name))
  ) {
    out.push(homeRoom);
  }

  return out;
}

function primaryGroupId(groupRaw: string): {
  id: string;
  groupName: string;
  coGroupIds: string[];
  coGroupNames: string[];
} {
  const cleaned = groupRaw.replace(/\s+/g, "");
  // สทลส.21-22 → primary 21, co-group 22 (joint session only)
  const multi = cleaned.match(/^(สทลส\.?)(\d+)[-–](\d+)$/i);
  if (multi) {
    const a = `${multi[1]}${multi[2]}`;
    const b = `${multi[1]}${multi[3]}`;
    const aName = a.startsWith("สทลส") ? a : `สทลส.${multi[2]}`;
    return {
      id: slugId("G", a),
      groupName: aName,
      coGroupIds: [slugId("G", b)],
      coGroupNames: [`สทลส.${multi[3]}`],
    };
  }
  const name = cleaned;
  return {
    id: slugId("G", name),
    groupName: name,
    coGroupIds: [],
    coGroupNames: [],
  };
}

function isActivitySubject(code: string, name: string): boolean {
  return (
    code.startsWith("30000") ||
    /กิจกรรม/.test(name) ||
    /activity/i.test(name)
  );
}

function isProjectSubject(name: string): boolean {
  return /โครงงาน/.test(name);
}

// ─── Teacher blocks ──────────────────────────────────────────────────────────

const TEACHER_HEADER_RE =
  /(นางสาว|นาง|นาย)\s*([ก-๙][ก-๙ ]{1,60}?)\s*ลำดับ\s*รหัส/g;

/** One block per "<teacher name> ลำดับ รหัส …" table. Empty when none found. */
function splitTeacherBlocks(text: string): TeacherBlock[] {
  const matches = [...text.matchAll(TEACHER_HEADER_RE)];
  const blocks: TeacherBlock[] = [];
  for (let i = 0; i < matches.length; i += 1) {
    const m = matches[i]!;
    const tokens = m[2]!.trim().split(/\s+/);
    // PDF text sometimes splits Thai letters ("เก รั มย์") — rejoin the surname
    const first = tokens[0] ?? "";
    const surname = tokens.slice(1).join("");
    const name = surname ? `${m[1]}${first} ${surname}` : `${m[1]}${first}`;
    const from = (m.index ?? 0) + m[0].length;
    const to = i + 1 < matches.length ? (matches[i + 1]!.index as number) : text.length;
    const subjects = extractSubjectLines(text.slice(from, to));
    if (subjects.length > 0) blocks.push({ name, subjects });
  }
  return blocks;
}

// ─── Brief page (rooms, unavailability, fixed windows) ───────────────────────

const DAY_MAP: Record<string, string> = {
  จันทร์: "MON",
  อังคาร: "TUE",
  พุธ: "WED",
  พฤหัสบดี: "THU",
  พฤหัส: "THU",
  ศุกร์: "FRI",
};
const DAY_RE = "(จันทร์|อังคาร|พุธ|พฤหัสบดี|พฤหัส|ศุกร์)";
const TIME_RE = "(\\d{1,2})\\s*[.:]\\s*(\\d{2})";

/** 10 periods of 60 min: 08:15–12:15 and 13:15–19:15 (matches mockData PERIOD_TIMES) */
const PERIOD_STARTS_MIN = [
  8 * 60 + 15,
  9 * 60 + 15,
  10 * 60 + 15,
  11 * 60 + 15,
  13 * 60 + 15,
  14 * 60 + 15,
  15 * 60 + 15,
  16 * 60 + 15,
  17 * 60 + 15,
  18 * 60 + 15,
];

function toMinutes(h: string, m: string): number {
  return Number(h) * 60 + Number(m);
}

function slotsInRange(dayTh: string, fromMin: number, toMin: number): string[] {
  const day = DAY_MAP[dayTh];
  if (!day) return [];
  const out: string[] = [];
  PERIOD_STARTS_MIN.forEach((start, idx) => {
    if (start >= fromMin && start + 60 <= toMin) out.push(`${day}_P${idx + 1}`);
  });
  return out;
}

function extractBriefContext(text: string): BriefContext {
  const flat = normalizeWhitespace(text.replace(/\n+/g, " "));
  const ctx: BriefContext = {
    rooms: [],
    projectRoom: null,
    teacherUnavailable: new Map(),
    groupUnavailable: new Map(),
    homeRoomSlots: [],
    activitySlots: [],
  };

  // Rooms: "ห้อง 11402 รองรับนักศึกษา 4 0 คน" (digits may be split by spaces)
  const roomRe = /ห้อง\s*(\d{5})\s*รองรับนักศึกษา\s*([\d ]{1,6}?)\s*คน/g;
  const seenRooms = new Set<string>();
  for (const m of flat.matchAll(roomRe)) {
    const capacity = Number(m[2]!.replace(/\s+/g, ""));
    if (!seenRooms.has(m[1]!) && capacity > 0) {
      seenRooms.add(m[1]!);
      ctx.rooms.push({ name: m[1]!, capacity });
    }
  }

  const project = flat.match(/โครงงาน[^\d]{0,80}?จัดสอนห้อง\s*(\d{5})/);
  if (project) ctx.projectRoom = project[1]!;

  const hr = flat.match(
    new RegExp(`Home\\s*Room\\s*ให้จัด(?:สอน)?วัน${DAY_RE}\\s*เวลา\\s*${TIME_RE}\\s*-\\s*${TIME_RE}`, "i")
  );
  if (hr) {
    ctx.homeRoomSlots = slotsInRange(
      hr[1]!,
      toMinutes(hr[2]!, hr[3]!),
      toMinutes(hr[4]!, hr[5]!)
    );
  }
  const act = flat.match(
    new RegExp(`วิชากิจกรรม\\s*ให้จัด(?:สอน)?วัน${DAY_RE}\\s*เวลา\\s*${TIME_RE}\\s*-\\s*${TIME_RE}`)
  );
  if (act) {
    ctx.activitySlots = slotsInRange(
      act[1]!,
      toMinutes(act[2]!, act[3]!),
      toMinutes(act[4]!, act[5]!)
    );
  }

  // Teacher section: "1. นาย… ตำแหน่ง … ติดประชุมทุกเช้าวันศุกร์ 2. นางสาว… "
  const secStart = flat.search(/ข\s*้\s*อมูลครูผู้สอน/);
  const secEnd = flat.search(/ข้อมูลห้องเรียน/);
  const section =
    secStart >= 0
      ? flat.slice(secStart, secEnd > secStart ? secEnd : undefined)
      : flat.slice(0, flat.search(/ลำดับ\s*รหัส/) > 0 ? flat.search(/ลำดับ\s*รหัส/) : 0);
  const segments = section.split(/(?=\d\s*\.\s*(?:นางสาว|นาง|นาย))/);

  for (const seg of segments) {
    const nm = seg.match(/(?:นางสาว|นาง|นาย)\s*([ก-๙]+)\s+([ก-๙]+)/);
    if (!nm) continue;
    const key = nm[1]!;
    const slots: string[] = [];

    for (const m of seg.matchAll(new RegExp(`ติดประชุมทุกเช้าวัน${DAY_RE}`, "g"))) {
      slots.push(...slotsInRange(m[1]!, PERIOD_STARTS_MIN[0]!, 12 * 60 + 15));
    }
    for (const m of seg.matchAll(new RegExp(`ติดประชุมทุกวัน${DAY_RE}`, "g"))) {
      slots.push(...slotsInRange(m[1]!, PERIOD_STARTS_MIN[0]!, 19 * 60 + 15));
    }
    for (const m of seg.matchAll(
      new RegExp(`ไม่สะดวก(?:เข้า)?สอน\\s*วัน${DAY_RE}\\s*ตั้งแต่เวลา\\s*${TIME_RE}`, "g")
    )) {
      slots.push(
        ...slotsInRange(m[1]!, toMinutes(m[2]!, m[3]!), 19 * 60 + 15)
      );
    }
    if (slots.length) {
      ctx.teacherUnavailable.set(key, [...new Set(slots)]);
    }

    for (const m of seg.matchAll(
      new RegExp(
        `นักศึกษากลุ่ม\\s*(สทลส\\.?\\s*\\d+)\\s*วัน${DAY_RE}\\s*เวลา\\s*${TIME_RE}\\s*-\\s*${TIME_RE}`,
        "g"
      )
    )) {
      const group = m[1]!.replace(/\s+/g, "");
      const gSlots = slotsInRange(
        m[2]!,
        toMinutes(m[3]!, m[4]!),
        toMinutes(m[5]!, m[6]!)
      );
      ctx.groupUnavailable.set(group, [
        ...(ctx.groupUnavailable.get(group) ?? []),
        ...gSlots,
      ]);
    }
  }

  return ctx;
}

// ─── Entity rows ─────────────────────────────────────────────────────────────

/** Build flat entity rows consumable by buildParsedUploadState */
export function teachingLoadToEntityRows(
  text: string
): {
  rows: Record<string, unknown>[];
  meta: Omit<TeachingLoadParseMeta, "source" | "pageCount">;
} {
  const normalized = normalizeWhitespace(text);

  let blocks = splitTeacherBlocks(normalized);
  if (blocks.length === 0) {
    // Legacy: single-teacher sheet
    const teacherName = extractTeacherName(normalized) ?? "อาจารย์จากไฟล์ PDF";
    const subjects = extractSubjectLines(normalized);
    blocks = subjects.length ? [{ name: teacherName, subjects }] : [];
  }

  if (blocks.length === 0) {
    throw new Error(
      "ไม่พบรายวิชาในไฟล์ PDF — ต้องการรหัสวิชา #####-#### และตัวเลข ท ป น ช (กลุ่มเรียนกรอกบนเว็บทีหลังได้)"
    );
  }

  const brief = extractBriefContext(normalized);
  const hasBriefRooms = brief.rooms.length > 0;

  // Groups (id → info). Single-group rows supply the real headcount.
  const groupMap = new Map<
    string,
    { id: string; groupName: string; count?: number }
  >();
  for (const block of blocks) {
    for (const s of block.subjects) {
      const g = primaryGroupId(s.groupRaw);
      const existing = groupMap.get(g.id);
      if (!existing) {
        groupMap.set(g.id, { id: g.id, groupName: g.groupName, count: s.count });
      } else if (existing.count == null && s.count != null) {
        existing.count = s.count;
      }
      g.coGroupIds.forEach((pid, idx) => {
        if (!groupMap.has(pid)) {
          groupMap.set(pid, { id: pid, groupName: g.coGroupNames[idx]! });
        }
      });
    }
  }

  const rows: Record<string, unknown>[] = [];

  const teacherIds = blocks.map((b, idx) => {
    const id = slugId("T", b.name);
    return blocks.findIndex((o) => slugId("T", o.name) === id) === idx
      ? id
      : `${id}_${idx + 1}`;
  });

  blocks.forEach((block, idx) => {
    const firstName = block.name
      .replace(/^(นางสาว|นาง|นาย)/, "")
      .split(" ")[0]!
      .replace(/\s+/g, "");
    const unavailable = brief.teacherUnavailable.get(firstName) ?? [];
    rows.push({
      entity: "teacher",
      id: teacherIds[idx],
      name: block.name,
      maxHoursPerDay: 10,
      maxHoursPerWeek: 40,
      unavailableSlots: unavailable.join("|"),
    });
  });

  if (hasBriefRooms) {
    for (const r of brief.rooms) {
      rows.push({
        entity: "room",
        id: `R_${r.name}`,
        name: r.name,
        type: r.name === brief.projectRoom ? "SPECIFIC" : "THEORY",
        capacity: r.capacity,
        unavailableSlots: "",
      });
    }
  } else {
    // Default rooms so solver can place lessons from a teaching-load sheet alone
    rows.push({
      entity: "room",
      id: "R_11403",
      name: "11403",
      type: "THEORY",
      capacity: 40,
      unavailableSlots: "",
    });
    rows.push({
      entity: "room",
      id: "R_11406",
      name: "11406",
      type: "SPECIFIC",
      capacity: 40,
      unavailableSlots: "",
    });
  }

  for (const g of groupMap.values()) {
    rows.push({
      entity: "classGroup",
      id: g.id,
      groupName: g.groupName,
      studentCount: g.count ?? 35,
      department: "IT",
      parallelGroupIds: "",
      unavailableSlots: (brief.groupUnavailable.get(g.groupName) ?? []).join("|"),
    });
  }

  blocks.forEach((block, tIdx) => {
    block.subjects.forEach((s, n) => {
      const g = primaryGroupId(s.groupRaw);
      const activity = isActivitySubject(s.code, s.name);
      const homeRoom = /home\s*room/i.test(s.name);
      const code = s.code.trim();

      let requiredRoomType: "THEORY" | "SPECIFIC";
      if (hasBriefRooms) {
        requiredRoomType =
          brief.projectRoom && isProjectSubject(s.name) ? "SPECIFIC" : "THEORY";
      } else {
        requiredRoomType = activity ? "SPECIFIC" : "THEORY";
      }

      let lockedSlots: string[] = [];
      if (homeRoom) lockedSlots = brief.homeRoomSlots;
      else if (activity) lockedSlots = brief.activitySlots;

      rows.push({
        entity: "subject",
        // Unique per teacher/row — the same code can repeat across teachers/groups
        id: slugId("S", `${tIdx + 1}_${n + 1}_${code || s.name}`),
        code,
        name: s.name,
        periodsPerWeek: s.hours,
        requiredRoomType,
        assignedTeacherId: teacherIds[tIdx],
        coGroupIds: g.coGroupIds.join("|"),
        classGroupId: g.id,
        lockedSlots: lockedSlots.join("|"),
      });
    });
  });

  const names = blocks.map((b) => b.name);
  return {
    rows,
    meta: {
      teacherName: names.join(", "),
      teacherNames: names,
      subjectCount: blocks.reduce((sum, b) => sum + b.subjects.length, 0),
    },
  };
}

async function loadPdfJs() {
  const pdfjs = await import("pdfjs-dist");
  // CDN worker — browser only
  pdfjs.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjs.version}/pdf.worker.min.mjs`;
  return pdfjs;
}

async function extractTextFromPdf(data: ArrayBuffer): Promise<{
  text: string;
  pageCount: number;
}> {
  const pdfjs = await loadPdfJs();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
  const parts: string[] = [];
  for (let i = 1; i <= doc.numPages; i += 1) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const line = content.items
      .map((item) => ("str" in item ? String(item.str) : ""))
      .join(" ");
    parts.push(line);
  }
  return { text: parts.join("\n"), pageCount: doc.numPages };
}

async function ocrPdfPages(data: ArrayBuffer): Promise<{
  text: string;
  pageCount: number;
}> {
  const pdfjs = await loadPdfJs();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("tha+eng");
  const parts: string[] = [];

  try {
    for (let i = 1; i <= doc.numPages; i += 1) {
      const page = await doc.getPage(i);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable for PDF OCR");
      await page.render({ canvasContext: ctx, viewport }).promise;
      const result = await worker.recognize(canvas);
      parts.push(result.data.text || "");
    }
  } finally {
    await worker.terminate();
  }

  return { text: parts.join("\n"), pageCount: doc.numPages };
}

export async function parseTeachingLoadPdf(file: File): Promise<{
  rows: Record<string, unknown>[];
  meta: TeachingLoadParseMeta;
}> {
  if (typeof window === "undefined") {
    throw new Error("PDF parsing is only available in the browser");
  }

  const data = await file.arrayBuffer();
  let textResult = await extractTextFromPdf(data);
  let source: TeachingLoadParseMeta["source"] = "text";

  const compact = textResult.text.replace(/\s+/g, "");
  if (compact.length < 40) {
    textResult = await ocrPdfPages(data);
    source = "ocr";
  }

  const { rows, meta } = teachingLoadToEntityRows(textResult.text);
  return {
    rows,
    meta: {
      ...meta,
      source,
      pageCount: textResult.pageCount,
    },
  };
}
