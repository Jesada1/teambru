/**
 * Write a local HTML preview of the teacher official form.
 * Run: npx tsx scripts/preview-teacher-form.ts
 */
import fs from "fs";
import path from "path";
import { solveSchedule } from "../engine/solver";
import { buildTeacherOfficialHtml } from "../lib/exportSchedule";
import { generateThanyalakScenario } from "../lib/mockData";

const input = generateThanyalakScenario();
const result = solveSchedule(input, 42);
const teacherId = input.teachers[0]!.id;
const { styles, body } = buildTeacherOfficialHtml(result, input, teacherId);

const html = `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="utf-8" />
  <title>Teacher form preview</title>
  <style>${styles}</style>
</head>
<body style="margin:0;background:#d8d8d8;padding:16px;">
${body}
</body>
</html>`;

const out = path.join(process.cwd(), "tmp-teacher-form-preview.html");
fs.writeFileSync(out, html, "utf8");
console.log(
  JSON.stringify(
    {
      out,
      hardConflictCount: result.hardConflictCount,
      assignmentCount: result.assignments.length,
      completionRate: result.completionRate,
    },
    null,
    2
  )
);
