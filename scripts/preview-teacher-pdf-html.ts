/**
 * Generate a browser-viewable teacher timetable HTML (same markup as PDF),
 * plus an A4-landscape fit frame and an html2canvas capture preview
 * that mirrors the real PDF export pipeline.
 * Usage: npx tsx scripts/preview-teacher-pdf-html.ts
 */
import { writeFileSync, mkdirSync } from "fs";
import { resolve } from "path";
import {
  generateDefaultTimeSlots,
  generateProvinceBriefV2Scenario,
} from "../lib/mockData";
import { solveSchedule } from "../engine/solver";
import { buildTeacherOfficialHtml } from "../lib/exportSchedule";

/** Match real college exports (10 periods through 19:15), not province8. */
const input = {
  ...generateProvinceBriefV2Scenario(),
  timeSlots: generateDefaultTimeSlots("school10"),
};
const result = solveSchedule(input, 42);
const teacherId = input.teachers[0]?.id;
if (!teacherId) throw new Error("No teacher in scenario");

const { styles, body } = buildTeacherOfficialHtml(result, input, teacherId, {
  institutionName: "วิทยาลัยเทคนิคบุรีรัมย์",
  semesterLabel: "2/2569",
});

const outDir = resolve(__dirname, "../public/export-preview");
mkdirSync(outDir, { recursive: true });
const outFile = resolve(outDir, "teacher-timetable-preview.html");

const html = `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="utf-8" />
  <title>PDF preview — teacher timetable</title>
  <style>
    html, body { margin: 0; background: #d1d5db; }
    body { padding: 16px; font-family: system-ui, sans-serif; }
    h1 { font-size: 14px; margin: 0 0 8px; color: #111; }
    .meta-line { font-size: 12px; color: #333; margin-bottom: 12px; }
    ${styles}
    .stage {
      display: flex;
      flex-wrap: wrap;
      gap: 20px;
      align-items: flex-start;
    }
    .a4-frame {
      width: 297mm;
      height: 210mm;
      background: #fff;
      box-shadow: 0 10px 40px rgb(0 0 0 / 0.18);
      overflow: hidden;
      position: relative;
      flex: 0 0 auto;
    }
    .a4-inner {
      position: absolute;
      left: 0;
      top: 0;
      transform-origin: top left;
    }
    .capture-host {
      position: fixed;
      left: -120vw;
      top: 0;
      background: #fff;
    }
    #canvas-preview {
      background: #fff;
      box-shadow: 0 10px 40px rgb(0 0 0 / 0.18);
      max-width: 100%;
    }
    #cell-zoom {
      border: 1px solid #111;
      background: #fff;
      image-rendering: pixelated;
    }
  </style>
</head>
<body>
  <h1>Teacher timetable export preview</h1>
  <div class="meta-line" id="stats">Measuring…</div>
  <div class="stage">
    <div>
      <div class="meta-line">A4 landscape fit (same math as PDF)</div>
      <div class="a4-frame" id="a4">
        <div class="a4-inner" id="a4-inner">${body}</div>
      </div>
    </div>
    <div>
      <div class="meta-line">html2canvas capture (same path as PDF export)</div>
      <canvas id="canvas-preview"></canvas>
      <div class="meta-line" style="margin-top:12px">Zoomed first filled cell from capture</div>
      <canvas id="cell-zoom" width="480" height="200"></canvas>
    </div>
  </div>
  <div class="capture-host" id="capture-host">${body}</div>
  <script src="https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js"></script>
  <script>
    function fit() {
      const frame = document.getElementById("a4");
      const inner = document.getElementById("a4-inner");
      const root = inner.querySelector(".tt-root");
      if (!root) return;
      const marginMm = 5;
      const usableW = frame.clientWidth - (marginMm / 25.4) * 96 * 2;
      const usableH = frame.clientHeight - (marginMm / 25.4) * 96 * 2;
      const w = root.scrollWidth;
      const h = root.scrollHeight;
      const scale = Math.min(usableW / w, usableH / h);
      const drawW = w * scale;
      const drawH = h * scale;
      inner.style.transform = "scale(" + scale + ")";
      inner.style.left = ((frame.clientWidth - drawW) / 2) + "px";
      inner.style.top = ((frame.clientHeight - drawH) / 2) + "px";
      const code = root.querySelector(".g-filled .code");
      const meta = root.querySelector(".g-filled .meta");
      const codePx = code ? parseFloat(getComputedStyle(code).fontSize) : 0;
      const metaPx = meta ? parseFloat(getComputedStyle(meta).fontSize) : 0;
      const pt = (px) => (px * scale * 72 / 96).toFixed(1);
      document.getElementById("stats").textContent =
        "HTML " + Math.round(w) + "×" + Math.round(h) +
        " · scale " + scale.toFixed(3) +
        " · code ~" + pt(codePx) + "pt · meta ~" + pt(metaPx) + "pt" +
        " · Friday on page: " + (root.innerText.includes("วันศุกร์") ? "yes" : "no");
    }

    async function captureLikePdf() {
      const host = document.getElementById("capture-host");
      const target = host.querySelector(".tt-root");
      if (!target || !window.html2canvas) {
        document.getElementById("stats").textContent += " · capture failed";
        return;
      }
      await document.fonts.ready;
      const canvas = await html2canvas(target, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        backgroundColor: "#ffffff",
        logging: false,
        windowWidth: Math.ceil(target.scrollWidth),
        width: Math.ceil(target.scrollWidth),
        scrollX: 0,
        scrollY: 0,
      });
      const preview = document.getElementById("canvas-preview");
      preview.width = canvas.width;
      preview.height = canvas.height;
      preview.style.width = "297mm";
      preview.style.height = "auto";
      preview.getContext("2d").drawImage(canvas, 0, 0);

      const cell = target.querySelector(".g-filled");
      const zoom = document.getElementById("cell-zoom");
      const zctx = zoom.getContext("2d");
      zctx.fillStyle = "#fff";
      zctx.fillRect(0, 0, zoom.width, zoom.height);
      if (cell) {
        const r = cell.getBoundingClientRect();
        const hostR = target.getBoundingClientRect();
        const scale = 2;
        const sx = Math.max(0, Math.floor((r.left - hostR.left) * scale));
        const sy = Math.max(0, Math.floor((r.top - hostR.top) * scale));
        const sw = Math.max(1, Math.floor(r.width * scale));
        const sh = Math.max(1, Math.floor(r.height * scale));
        zctx.imageSmoothingEnabled = false;
        zctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, zoom.width, zoom.height);
      }
      document.getElementById("stats").textContent += " · canvas capture ok";
    }

    document.fonts.ready.then(() => {
      fit();
      captureLikePdf();
    });
    window.addEventListener("resize", fit);
    setTimeout(fit, 200);
  </script>
</body>
</html>`;

writeFileSync(outFile, html, "utf8");
console.log(`Wrote ${outFile}`);
console.log(`Open via: http://localhost:3000/export-preview/teacher-timetable-preview.html`);
console.log(`Teacher: ${input.teachers[0]?.name} (${teacherId})`);
