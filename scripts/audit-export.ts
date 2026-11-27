/**
 * Audit Excel + PDF HTML export outputs for usability.
 * Run: npx tsx scripts/audit-export.ts
 */
import fs from "fs";
import path from "path";
import { solveSchedule } from "../engine/solver";
import {
  buildGenericMatrixHtml,
  buildScheduleWorkbook,
  buildTeacherOfficialHtml,
} from "../lib/exportSchedule";
import { generateThanyalakScenario } from "../lib/mockData";

type Check = { name: string; ok: boolean; detail?: string };

async function main() {
  const input = generateThanyalakScenario();
  const result = solveSchedule(input, 42);
  const checks: Check[] = [];

  checks.push({
    name: "solve has assignments",
    ok: result.assignments.length > 0,
    detail: `assignments=${result.assignments.length} hard=${result.hardConflictCount}`,
  });

  const meta = {
    institutionName: "วิทยาลัยเทคนิคบุรีรัมย์",
    semesterLabel: "2/2569",
  };

  const { workbook, XLSX } = await buildScheduleWorkbook(result, input, meta);
  checks.push({
    name: "excel has one sheet per teacher (college form)",
    ok: workbook.SheetNames.length === input.teachers.length,
    detail: `sheets=${workbook.SheetNames.join(" | ")}`,
  });

  const firstSheetName = workbook.SheetNames[0]!;
  const teacherSheet = workbook.Sheets[firstSheetName]!;
  const teacherRows = XLSX.utils.sheet_to_json(teacherSheet, {
    header: 1,
    defval: "",
    raw: false,
  }) as unknown[][];
  const flat = teacherRows.map((r) => r.join(" | ")).join("\n");
  checks.push({
    name: "excel college form has Thai institution",
    ok: flat.includes("วิทยาลัยเทคนิคบุรีรัมย์"),
  });
  checks.push({
    name: "excel college form has subject hour columns",
    ok:
      flat.includes("รหัสวิชา") &&
      flat.includes("รายวิชาที่สอน") &&
      flat.includes("ท.") &&
      flat.includes("ช."),
  });
  const titleCell = teacherSheet["A1"] as { s?: { border?: unknown } } | undefined;
  const gridSample = Object.values(teacherSheet).find(
    (cell) =>
      cell &&
      typeof cell === "object" &&
      "v" in cell &&
      String((cell as { v?: unknown }).v).includes("วันจันทร์")
  ) as { s?: { border?: { top?: { style?: string } } } } | undefined;
  checks.push({
    name: "excel cells have black grid borders",
    ok:
      Boolean(titleCell?.s?.border) &&
      gridSample?.s?.border?.top?.style === "thin",
  });
  checks.push({
    name: "excel layout matches the pdf sections",
    ok:
      flat.includes("ข้อมูลอาจารย์ / เอกสาร") &&
      flat.includes("วัน / เวลา") &&
      flat.includes("07:30-08:15") &&
      flat.includes("รวมทั้งหมด"),
  });

  checks.push({
    name: "excel college form has weekly grid",
    ok:
      flat.includes("ตารางสอนรายสัปดาห์") &&
      flat.includes("วันจันทร์") &&
      flat.replace(/\s+/g, "").includes("กิจกรรมหน้าเสาธง"),
    detail: `rows=${teacherRows.length}`,
  });

  const outXlsx = path.join(process.cwd(), "tmp-export-audit.xlsx");
  XLSX.writeFile(workbook, outXlsx);
  const xlsxSize = fs.statSync(outXlsx).size;
  checks.push({
    name: "excel file written",
    ok: xlsxSize > 2000,
    detail: `bytes=${xlsxSize} path=${outXlsx}`,
  });

  // Round-trip read (use read + buffer — ESM build may omit readFile)
  const roundTrip = XLSX.read(fs.readFileSync(outXlsx) as Buffer, {
    type: "buffer",
  });
  const rtSheetName = roundTrip.SheetNames[0]!;
  const rtSheet = XLSX.utils.sheet_to_json(roundTrip.Sheets[rtSheetName]!, {
    header: 1,
    defval: "",
    raw: false,
  }) as unknown[][];
  checks.push({
    name: "excel round-trip preserves Thai",
    ok: rtSheet.some((r) => r.some((c) => String(c).includes("วิทยาลัย"))),
  });

  const teacherId = input.teachers[0]!.id;
  const teacherHtml = buildTeacherOfficialHtml(result, input, teacherId, meta);
  checks.push({
    name: "teacher html has tt-root",
    ok: teacherHtml.body.includes('class="tt-root"'),
  });
  checks.push({
    name: "teacher html has subject rows",
    ok: teacherHtml.body.includes("รายวิชาที่สอน"),
  });
  checks.push({
    name: "teacher html has schedule grid",
    ok: teacherHtml.body.includes("g-filled") || teacherHtml.body.includes("g-empty"),
  });
  checks.push({
    name: "teacher html escapes safely",
    ok: !teacherHtml.body.includes("<script"),
  });

  const matrixHtml = buildGenericMatrixHtml(result, input, {
    ...meta,
    viewMode: "classGroup",
    entityId: input.classGroups[0]?.id,
    viewLabel: "กลุ่มเรียน",
    entityLabel: input.classGroups[0]?.groupName,
  });
  checks.push({
    name: "matrix html has Thai days",
    ok: matrixHtml.body.includes("วันจันทร์"),
  });
  checks.push({
    name: "matrix html has lessons or empty cells",
    ok:
      matrixHtml.body.includes("lesson") || matrixHtml.body.includes('class="empty"'),
  });

  const previewDir = path.join(process.cwd(), "public");
  if (!fs.existsSync(previewDir)) fs.mkdirSync(previewDir);
  const teacherPreview = path.join(previewDir, "tmp-export-teacher.html");
  const matrixPreview = path.join(previewDir, "tmp-export-matrix.html");
  fs.writeFileSync(
    teacherPreview,
    `<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"/><title>Teacher export</title><style>${teacherHtml.styles}</style></head><body style="margin:0;background:#ddd;padding:12px">${teacherHtml.body}</body></html>`,
    "utf8"
  );
  fs.writeFileSync(
    matrixPreview,
    `<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"/><title>Matrix export</title><style>${matrixHtml.styles}</style></head><body style="margin:0;background:#ddd;padding:12px">${matrixHtml.body}</body></html>`,
    "utf8"
  );
  checks.push({
    name: "wrote HTML previews to public/",
    ok: fs.existsSync(teacherPreview) && fs.existsSync(matrixPreview),
  });

  const failed = checks.filter((c) => !c.ok);
  console.log(
    JSON.stringify(
      {
        passed: checks.filter((c) => c.ok).length,
        failed: failed.length,
        checks,
        previews: {
          teacher: "/tmp-export-teacher.html",
          matrix: "/tmp-export-matrix.html",
          xlsx: outXlsx,
        },
      },
      null,
      2
    )
  );
  if (failed.length) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
