// Cross-checks js/data-s27.js (Spring 2027) for internal consistency and
// against the raw offerings extract (data/raw/offerings-s27.txt):
//   node scripts/validate-s27.js
// Exit code 1 on hard errors; warnings are informational.

"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.dirname(__dirname);
global.window = {};
eval(fs.readFileSync(path.join(ROOT, "js", "data-s27.js"), "utf8"));
eval(fs.readFileSync(path.join(ROOT, "js", "syllabi-s26.js"), "utf8"));
eval(fs.readFileSync(path.join(ROOT, "js", "syllabi-s27.js"), "utf8"));
eval(fs.readFileSync(path.join(ROOT, "js", "common.js"), "utf8"));
const DATA = global.window.COURSE_DATA;
const SYL26 = global.window.SYLLABI_S26;
const SYL27 = global.window.SYLLABI;
const APP = global.window.APP;
const RAW = fs.readFileSync(path.join(ROOT, "data", "raw", "offerings-s27.txt"), "utf8");

const errors = [], warnings = [];
const err = (m) => errors.push(m);
const warn = (m) => warnings.push(m);
const codes = Object.keys(DATA.courses);

// Document totals that don't add up on their own (cores + listed elective
// slots != the "Total" line). Reported as warnings, not errors.
const KNOWN_TOTAL_MISMATCH = {
  "ug4-chd": "doc lists Ethics 2 + HSS + Open + CS + HP4 = 16 but prints Total 18"
};

/* ---- per-course ---- */
for (const code of codes) {
  const c = DATA.courses[code];
  if (!/^[A-Z]{2}\d\.\d{3}[ab]?$/.test(code) && !/^NEW-\d+$/.test(code))
    warn(`${code}: unusual course code format`);
  const m = /^(\d+)-(\d+)-(\d+)-(\d+)$/.exec(c.ltpc);
  if (m) {
    if (parseInt(m[4], 10) !== c.credits) err(`${code}: credits ${c.credits} != L-T-P-C ${c.ltpc}`);
  } else if (!/^\d+\s*Cr$/i.test(c.ltpc)) {
    err(`${code}: unparseable ltpc "${c.ltpc}"`);
  }
  if (c.half && !["H1", "H2", "H"].includes(c.half)) err(`${code}: bad half "${c.half}"`);
  const nameHalf = /\((H1|H2|H)\)/.exec(c.name);
  if (nameHalf && nameHalf[1] !== c.half) err(`${code}: name says ${nameHalf[1]} but half is ${c.half}`);
  if (c.sections.length) err(`${code}: has meeting slots, but no Spring timetable is published yet`);
  for (const cat of c.categories)
    if (!DATA.categories[cat]) err(`${code}: unknown category "${cat}"`);
  // Every real code must appear in the PDF text.
  if (!/^NEW-/.test(code)) {
    const base = code.replace(/[ab]$/, "");
    const inRaw = RAW.includes(code) || RAW.includes(base);
    if (!inRaw) err(`${code}: not found in offerings-s27.txt`);
  }
}

/* ---- every code in the PDF is in the data ---- */
const rawCodes = new Set((RAW.match(/\b[A-Z]{2}\d\.\d{3}[ab]?\b/g) || []));
// Known typos / split codes in the document.
const RAW_ALIASES = {
  "OC2.104": "OC1.104 (doc typo: UG2 CGD 'Sports-4' printed as OC2.104)"
};
for (const rc of rawCodes) {
  if (DATA.courses[rc] || RAW_ALIASES[rc]) continue;
  if (DATA.courses[rc + "a"] || DATA.courses[rc + "b"]) continue;
  err(`${rc}: appears in the offerings PDF but not in data-s27.js`);
}

/* ---- categories ---- */
const catCounts = {};
for (const code of codes)
  for (const cat of DATA.courses[code].categories) catCounts[cat] = (catCounts[cat] || 0) + 1;
for (const cat of Object.keys(DATA.categories))
  if (!catCounts[cat]) warn(`category "${cat}" has no courses`);

/* ---- programmes ---- */
for (const [pid, p] of Object.entries(DATA.programmes)) {
  let sum = 0;
  for (const code of p.required) {
    const c = DATA.courses[code];
    if (!c) { err(`${pid}: required course ${code} not found`); continue; }
    sum += c.credits || 0;
  }
  sum += p.electiveCredits || 0;
  const total = parseInt(p.totalCredits, 10);
  if (sum !== total) {
    const msg = `${pid}: cores + elective slots = ${sum}, doc total = ${total}`;
    if (KNOWN_TOTAL_MISMATCH[pid]) warn(`${msg} (${KNOWN_TOTAL_MISMATCH[pid]})`);
    else err(msg);
  }
}

/* ---- syllabi: S27 first, S26 stand-in, else "will be updated" (as dashboard.js) ---- */
const shown = codes.filter((c) => !DATA.courses[c].nonCourse);
const wordsOf = (t) => new Set(String(t || "").toLowerCase().match(/[a-z]{4,}/g) || []);
const groups = { s27: [], s26: [], none: [] }, changed = [];
for (const code of shown) {
  const c = DATA.courses[code];
  const cur = APP.syllabusFor(SYL27, code), prev = APP.syllabusFor(SYL26, code);
  const syl = cur || prev;
  (cur ? groups.s27 : prev ? groups.s26 : groups.none).push(code);
  if (syl) {
    // Same code should mean the same course: the titles must share a word.
    if (![...wordsOf(c.name)].some((w) => wordsOf(syl.title).has(w)))
      err(`${code}: syllabus title "${syl.title}" doesn't look like "${c.name}"`);
    if (!syl.outcomes && !syl.topics && !syl.raw) warn(`${code}: syllabus record is empty`);
  }
  const fc = prev && APP.facultyChange(c.faculty, prev.faculty);
  if (fc) changed.push(`${code}: ${fc.before}  ->  ${c.faculty.join(" + ")}`);
}
// S27 syllabus entries with no course: either not in the offerings V1, or a code mismatch.
const orphans = Object.keys(SYL27).filter((k) => !DATA.courses[k] && !DATA.courses[k + "a"]);
console.log(`syllabus: S27 for ${groups.s27.length}, S26 stand-in for ${groups.s26.length} ` +
  `(${groups.s26.join(", ")}), none for ${groups.none.length} (${groups.none.join(", ")})`);
console.log(`S27 syllabus entries not in the offerings: ${orphans.map((k) => k + " " + SYL27[k].title).join("; ")}`);
console.log(`faculty changed since Spring 2026 (${changed.length}):\n  ` + changed.join("\n  "));

const visible = codes.filter((c) => !DATA.courses[c].nonCourse).length;
console.log(`courses: ${codes.length} (${visible} shown on the dashboard), programmes: ${Object.keys(DATA.programmes).length}`);
warnings.forEach((w) => console.log("warn: " + w));
errors.forEach((e) => console.log("ERROR: " + e));
if (errors.length) { console.log(`${errors.length} error(s)`); process.exit(1); }
console.log("ok");
