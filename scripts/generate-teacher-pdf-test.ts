/**
 * Build a standalone HTML page that runs the REAL PDF pipeline
 * (html2canvas → jsPDF) and writes artifacts for visual QA.
 *
 * Usage: npx tsx scripts/generate-teacher-pdf-test.ts
 * Then open: http://localhost:3000/export-preview/pdf-pipeline-test.html
 */
import { writeFileSync, mkdirSync } from "fs";
import { resolve } from "path";
import {
  generateDefaultTimeSlots,
  generateProvinceBriefV2Scenario,
} from "../lib/mockData";
import { solveSchedule } from "../engine/solver";
import { buildTeacherOfficialHtml } from "../lib/exportSchedule";

const input = {
  ...generateProvinceBriefV2Scenario(),
  timeSlots: generateDefaultTimeSlots("school10"),
};
const result = solveSchedule(input, 42);
const teacherId = input.teachers[0]?.id;
if (!teacherId) throw new Error("No teacher");

const { styles, body } = buildTeacherOfficialHtml(result, input, teacherId, {
  institutionName: "วิทยาลัยเทคนิคบุรีรัมย์",
  semesterLabel: "2/2569",
});

const outDir = resolve(__dirname, "../public/export-preview");
mkdirSync(outDir, { recursive: true });
const outFile = resolve(outDir, "pdf-pipeline-test.html");

const html = `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="utf-8" />
  <title>Real PDF pipeline test</title>
  <style>
    body { margin: 0; padding: 12px; background: #333; color: #fff; font-family: system-ui, sans-serif; }
    #status { margin-bottom: 10px; font-size: 13px; }
    .row { display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-start; }
    canvas, img { background: #fff; box-shadow: 0 4px 20px rgb(0 0 0 / 0.4); }
    #subjects-crop { border: 2px solid #0f0; }
    #host { position: fixed; left: -140vw; top: 0; background: #fff; }
    ${styles}
  </style>
</head>
<body>
  <div id="status">Running real PDF pipeline (html2canvas → jsPDF)…</div>
  <div class="row">
    <div>
      <div>Subjects panel crop from PDF canvas</div>
      <canvas id="subjects-crop"></canvas>
    </div>
    <div>
      <div>Full page as embedded in PDF</div>
      <canvas id="page-preview" style="width:900px;height:auto;"></canvas>
    </div>
  </div>
  <div id="host">${body}</div>
  <script src="https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js"></script>
  <script>
    async function run() {
      const status = document.getElementById("status");
      try {
        await document.fonts.ready;
        await new Promise((r) => setTimeout(r, 200));
        const target = document.querySelector("#host .tt-root");
        if (!target) throw new Error("missing .tt-root");
        const captureWidth = Math.ceil(Math.max(target.scrollWidth, target.offsetWidth, 1000));
        document.getElementById("host").style.width = captureWidth + "px";

        const canvas = await html2canvas(target, {
          scale: 2,
          useCORS: true,
          allowTaint: true,
          backgroundColor: "#ffffff",
          logging: false,
          windowWidth: captureWidth,
          width: captureWidth,
          scrollX: 0,
          scrollY: 0,
          onclone: (doc) => {
            const cloned = doc.querySelector("#host .tt-root");
            if (!cloned) return;
            cloned.style.color = "#000";
            cloned.querySelectorAll("*").forEach((el) => {
              el.style.color = "#000";
              el.style.opacity = "1";
              el.style.removeProperty("-webkit-text-fill-color");
            });
          },
        });

        const page = document.getElementById("page-preview");
        page.width = canvas.width;
        page.height = canvas.height;
        page.getContext("2d").drawImage(canvas, 0, 0);

        const panel = target.querySelector(".subjects-panel");
        const crop = document.getElementById("subjects-crop");
        if (panel) {
          const hostR = target.getBoundingClientRect();
          const r = panel.getBoundingClientRect();
          const s = 2;
          const sx = Math.max(0, Math.floor((r.left - hostR.left) * s));
          const sy = Math.max(0, Math.floor((r.top - hostR.top) * s));
          const sw = Math.max(1, Math.floor(r.width * s));
          const sh = Math.max(1, Math.floor(r.height * s));
          crop.width = sw;
          crop.height = sh;
          crop.style.width = Math.min(900, sw) + "px";
          crop.style.height = "auto";
          crop.getContext("2d").drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
        }

        const { jsPDF } = window.jspdf;
        const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
        const pageW = doc.internal.pageSize.getWidth();
        const pageH = doc.internal.pageSize.getHeight();
        const margin = 5;
        const usableW = pageW - margin * 2;
        const usableH = pageH - margin * 2;
        const scale = Math.min(usableW / canvas.width, usableH / canvas.height);
        const drawW = canvas.width * scale;
        const drawH = canvas.height * scale;
        const offsetX = margin + (usableW - drawW) / 2;
        const offsetY = margin + (usableH - drawH) / 2;
        const img = canvas.toDataURL("image/png");
        doc.addImage(img, "PNG", offsetX, offsetY, drawW, drawH, undefined, "FAST");
        while (doc.getNumberOfPages() > 1) doc.deletePage(doc.getNumberOfPages());

        const dataUri = doc.output("datauristring");
        window.__PDF_DATA_URI__ = dataUri;
        window.__PDF_META__ = {
          pageW, pageH, margin, usableW, usableH,
          drawW, drawH, offsetX, offsetY, scale,
          pages: doc.getNumberOfPages(),
          fillW: drawW / usableW,
          fillH: drawH / usableH,
        };
        window.__SUBJECTS_CROP_PNG__ = crop.toDataURL("image/png");
        window.__PAGE_PNG__ = canvas.toDataURL("image/png");
        window.__PIPELINE_DONE__ = true;

        doc.save("teacher-timetable-A4-landscape.pdf");

        const m = window.__PDF_META__;
        status.textContent =
          "A4 landscape PDF OK · page " + m.pageW + "×" + m.pageH + "mm" +
          " · pages " + m.pages +
          " · fill " + Math.round(m.fillW * 100) + "%×" + Math.round(m.fillH * 100) + "%" +
          " · margin " + m.margin + "mm · ready to print";
      } catch (err) {
        window.__PIPELINE_DONE__ = false;
        window.__PIPELINE_ERROR__ = String(err && err.message ? err.message : err);
        status.textContent = "FAILED: " + window.__PIPELINE_ERROR__;
        status.style.color = "#f88";
      }
    }
    run();
  </script>
</body>
</html>`;

writeFileSync(outFile, html, "utf8");
console.log(`Wrote ${outFile}`);
console.log("Open http://localhost:3000/export-preview/pdf-pipeline-test.html");
console.log("That page generates a real PDF via html2canvas+jsPDF (same as app export).");
