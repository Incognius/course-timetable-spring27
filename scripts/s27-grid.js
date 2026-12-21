// Parser for the Spring 2027 lecture timetable grid
// (data/raw/timetable-s27.txt, extracted from Lecture-Timetable_S27-V*.pdf by
// scripts/extract_pdfs.py). Shared by scripts/validate-s27.js (cross-check of
// js/data-s27.js) and usable on its own:
//   node scripts/s27-grid.js        -> prints "CODE<TAB>Mon1 Thu1 ..." per course
//
// Grid layout (pdfplumber table rows, cells joined by " || "):
//   lecture row: [day, P1, P2, P3, '', lunch, P4, P5, P6], day like "Mon; (A)"
//   lab row:     same columns but no day label; belongs to the row above.
//                Lab blocks span several periods; the span comes from the
//                time written in the cell (see LAB_SPAN below).
// Inside a cell, entries are separated by "; ", and long names also wrap with
// "; ", so consecutive fragments are joined (longest match first, up to 4).

"use strict";
const fs = require("fs");
const path = require("path");

const COL_PERIOD = { 1: 1, 2: 2, 3: 3, 6: 4, 7: 5, 8: 6 };
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function normName(s) {
  return s.toLowerCase()
    .replace(/\((h1\s*[&+]\s*h2|h1|h2|h|lab|lecture)\)/g, " ")
    .replace(/\([^)]*\d\s*(am|pm)\)/g, " ") // "(2-5pm)", "(10 – 1pm)"
    .replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
}

// Grid names that differ from the offerings document's names (normName form).
const ALIAS = {
  "data structures and algorithms section a b and c": "CS1.201",
  "linear algebra section a b and c": "MA2.101",
  "computer systems organization section a and b": "CS2.201",
  "introduction to software systems a and b": "CS6.201",
  "intro to human sciences ug2 ece d cld cgd and ug3 cnd sec a": "HS8.102a",
  "intro to human sciences ug2 cse d sec b": "HS8.102b",
  "science ii sec a ug2 cse csd": "SC1.111a",
  "science ii sec b ug3 ece ecd cld chd cgd": "SC1.111b",
  "value education ii": "OC3.102",
  "introduction to algorithms engineering": "CS1.305",
  "responsible and safe ai": "CS7.405",
  "behavioral research statistical methods": "CG3.403",
  "robotics planning and navigation": "EC4.403",
  "ecoinformatics": "GS3.404",
  "cyber law and cybersecurity": "OC6.401",
  "multimodal nlp": "CL3.413",
  "topics in architecture for nlp": "CL3.414",
  "theory of innovation": "OC6.302",
  "cognitive science and ai": "CG3.501",
  "machine learning for communication": "EC5.414",
  // Wed shows the pair as one "(H1+H2)" entry; Sat lists I (H1) and II (H2).
  "fairness privacy and ethics": ["CS7.504a", "CS7.504b"],
  "fairness privacy and ethics i": "CS7.504a",
  "fairness privacy and ethics ii": "CS7.504b",
  "migrants and migration in modern south asia": "HS3.305",
  "music mind and technology": "CG4.401",
  "condensed matter physics with ultracold atoms": "SC1.426",
  "literature and the ethics of teiling a story": "HS0.210", // "TeIling" typo in the PDF
  "continuous variable quantum information theory and computation": "MA7.501",
  "intro to iot": "CS3.303",
  "analog electronics circuits": "EC2.103",
  "micro and nano fabrication technology lab 10 30 am to 5 30pm": "EC2.417", // V3 cell missing "("
  "business finance 2 00 to 5 00 pm": "PD2.422",
  // "Compilers" (Tue6/Fri6) is CS1.403; "Compilers for Machine Learning"
  // (CS1.411) is its own entry and matches by name.
  "cognitive science seminar": "CG9.600",
  "geospatial for sustainable development": "GS3.401",
  // V4 adds a second section of Algorithms Engineering in the same slot.
  "introduction to algorithms engineering cs1 305b": "CS1.305",
  "introduction to algorithms engineering cs1 405b": "CS1.305", // V6 misprints the code as CS1.405b
  "compilers": "CS1.403"
};

// Grid entries with no course in the offerings V2 document.
const NOT_OFFERED = new Set([
  "ethics of witnessing", // in timetable V1, dropped from offerings V2
  "engineering virtual reality systems", // CS6.402 is not in offerings V2
  "ai in structural engineering" // new in timetable V6 (Mon/Thu 2 PM); not in offerings V3 or syllabus V3
]);

// Non-course cells.
const IGNORE = /^(l|u|n|c|h|b|r|e|a|k|tutorial slot|11 40 12 40|12 40 1 40|free slot|free slot fsis|1 2 pm)$/;

function lunchFree(s) { return normName(s); }

function buildIndex(courses) {
  const idx = {};
  for (const code of Object.keys(courses)) {
    const c = courses[code];
    idx[normName(c.name)] = code;
  }
  for (const k of Object.keys(ALIAS)) idx[k] = ALIAS[k];
  return idx;
}

// Periods a lab-row cell covers, from the time written in it.
function labSpan(col, text) {
  const p = COL_PERIOD[col];
  if (/8\.30\s*am\s*to\s*6\.30\s*pm/i.test(text)) return p <= 3 ? [1, 2, 3] : [4, 5, 6];
  return [p, p + 1]; // 10-1pm, 2-5pm, unlabelled IoT lab: 3-hour block
}

function parseGrid(raw, courses) {
  const index = buildIndex(courses);
  const entries = []; // {day, period, code, text, lab}
  const unmatched = []; // {day, period, text}
  let day = null;
  for (const line of raw.split("\n")) {
    if (!line.includes(" || ")) continue;
    const cells = line.split(" || ");
    const label = cells[0].trim();
    if (/^\d|^$/.test(label) && /\(1\)/.test(line)) continue; // header row
    const m = /^(Mon|Tue|Wed|Thu|Fri|Sat)\b/.exec(label);
    const lab = !m;
    if (m) day = m[1];
    if (!day) continue;
    for (const col of Object.keys(COL_PERIOD).map(Number)) {
      const cell = (cells[col] || "").trim();
      if (!cell) continue;
      const frags = cell.split(";").map((s) => s.trim()).filter(Boolean);
      let i = 0;
      while (i < frags.length) {
        let hit = null;
        for (let take = Math.min(4, frags.length - i); take >= 1; take--) {
          const key = normName(frags.slice(i, i + take).join(" "));
          if (index[key] || NOT_OFFERED.has(key)) { hit = { key, take }; break; }
        }
        if (hit) {
          const text = frags.slice(i, i + hit.take).join(" ");
          if (index[hit.key]) {
            const periods = lab ? labSpan(col, text) : [COL_PERIOD[col]];
            for (const code of [].concat(index[hit.key]))
              for (const p of periods) entries.push({ day, period: p, code, text, lab });
          }
          i += hit.take;
          continue;
        }
        const key = normName(frags[i]);
        if (key && !IGNORE.test(key) && !/^\(/.test(frags[i]))
          unmatched.push({ day, period: COL_PERIOD[col], text: frags[i] });
        i++;
      }
    }
  }
  return { entries, unmatched };
}

// code -> "Mon1 Thu1 ..." in day/period order
function meetStrings(entries) {
  const by = {};
  for (const e of entries) (by[e.code] = by[e.code] || new Set()).add(e.day + e.period);
  const out = {};
  for (const code of Object.keys(by)) {
    out[code] = [...by[code]].sort((a, b) =>
      DAYS.indexOf(a.slice(0, 3)) - DAYS.indexOf(b.slice(0, 3)) || a.slice(3) - b.slice(3)).join(" ");
  }
  return out;
}

module.exports = { parseGrid, meetStrings, normName, ALIAS, NOT_OFFERED };

if (require.main === module) {
  const ROOT = path.join(__dirname, "..");
  global.window = {};
  eval(fs.readFileSync(path.join(ROOT, "js", "data-s27.js"), "utf8"));
  const raw = fs.readFileSync(path.join(ROOT, "data", "raw", "timetable-s27.txt"), "utf8");
  const { entries, unmatched } = parseGrid(raw, window.COURSE_DATA.courses);
  const meets = meetStrings(entries);
  for (const code of Object.keys(meets)) console.log(code + "\t" + meets[code]);
  for (const u of unmatched) console.log(`UNMATCHED ${u.day}${u.period}: ${u.text}`);
}
