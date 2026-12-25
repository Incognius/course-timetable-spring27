# IIIT-H Spring 2027 — Course Dashboard

A static site for exploring the courses offered in **Spring 2027 (2026-27
Semester II)**.

- **Courses** (`index.html`) — every course from `CourseOfferings-S27-V3.pdf`
  (14 Dec 2026) as a filterable tile (code, credits, faculty, category, seat
  cap), with Spring-only lists (UG2 breadth buckets, UG2 ECE 2-credit
  foundation streams, Ethics 2 electives, Bouquet CPS, CGD electives). Every course
  now has a real code (V3 assigned codes to the ones V2 listed as "New").
- **Course details** — from the **Spring 2027 syllabus**
  (`Courses-Syllabus_S27-V3.pdf`, 17 Dec 2026 → `js/syllabi-s27.js`) for 148
  of the 152 courses. A course missing from it would fall back to its
  **Spring 2026 syllabus** (`Courses-Syllabus_S26-V1.pdf` → `js/syllabi-s26.js`)
  with a note that it may not be fully accurate for Spring 2027; with V3 no
  course needs that. The four with no syllabus (Sports-2, Sports-4, Geospatial
  for Sustainable Development, Micro and Nano Fabrication Technology Lab) say
  *"Will be updated once Syllabus doc is released."* If the professor changed
  since Spring 2026, the details highlight it and show who taught it then.
- **Timetable** (`timetable.html`) — the builder: pick a programme (cores
  fill in), add electives by click or drag, see clashes and the credit total,
  export it as an `.ics`, a PNG image or a one-page PDF (`js/export.js`
  draws the grid on a canvas; the PDF embeds that drawing, no library).
  Slots come from `Lecture-Timetable_S27-V6.pdf`.
- **Search** (both pages) — by code, name, faculty or short name: initials
  are worked out from each course name, so "mlns", "smai", "dvd", "pois",
  "ssp", "rl" or "tkhs1" find their course with no list to maintain
  (`shortNames` in `js/common.js`). Exact short-name hits come first.

**Semester switch** — the toggle in the header flips the whole site between
**Spring 2027** (default) and **Monsoon 2026** (last semester: offerings V5,
the consolidated lecture timetable, syllabus V1). Each semester is its own
data set and keeps its own saved timetable selection; the choice is
remembered in the browser and carried in the URL (`?sem=m26`), so a link
opens the same semester. `js/semester.js` lists the semesters and their data
files and loads them before the shared page code.

Everything is client-side vanilla JS — no build step, no backend.
Page views are counted with [GoatCounter](https://www.goatcounter.com/)
(`incog.goatcounter.com`, no cookies); the snippet is at the end of
`index.html` and `timetable.html`.

Data: `js/data-s27.js`, `js/syllabi-s27.js` and `js/syllabi-s26.js`
(regenerate the syllabi with `python scripts/build_syllabi.py s27` / `s26`;
courses the S27 syllabus marks "New"/"TBD" are mapped to their offerings code
in `TITLE_TO_CODE_S27`), checked by `node scripts/validate-s27.js`. That check
confirms every course code in the PDF is in the data, that each programme's
cores plus elective slots add up to the document's total, that each S26
syllabus matched by code has a matching title, and that every slot matches
the timetable grid in both directions; it also lists every faculty change it
detects and any clash between a programme's own cores. Faculty names are
matched loosely (`facultyChange` in `js/common.js`) because the docs spell
them inconsistently.

### Spring timetable slots

The slots live in the `MEET` table in `js/data-s27.js`, generated from the
grid with `node scripts/s27-grid.js` (grid names that differ from the
offerings names are in its `ALIAS` table). Lab blocks span the periods their
time covers (e.g. *2–5pm* = periods 4 and 5). Things the published grid does
that are kept as published, each with a note on the course:

- Irregular slots: Introduction to Information Security (Mon/Thu 15:35,
  marked H2 in the grid; offerings say H1) and Value Education II
  (Wed only). The Micro and Nano Fabrication Technology Lab runs Wednesday
  10:30–17:30 (periods 2–5).
- *"Compilers"* (Tue/Fri 17:10) is CS1.403; Compilers for Machine Learning
  (CS1.411) has its own slot. Sports-2, Sports-4 and Molecular Symmetry and
  Quantum Mechanics (dropped from timetable V4) have no slot. V4 also lists a
  second section of Introduction to Algorithms Engineering in the same slot
  as the first (printed CS1.305b in V4, CS1.405b in V6).
- V6 moved Statistical Mechanics (H2) to Tue/Fri 11:40 and Analysis & Design
  of Precast and Prestressed Structures to Mon/Thu 15:35.
- *Engineering Virtual Reality Systems* and *AI in Structural Engineering*
  (new in V6, Mon/Thu 14:00) are in the grid but not in the offerings, so
  they are skipped.
- Timetable V2 resolved the three core clashes V1 had (UG1 CHD, UG2 CSE,
  UG2 ECE); the validator reports any that come back.
- The Spring 2027 academic calendar isn't out, so the `.ics` export assumes
  4 Jan – 24 Apr 2027 (`startDate` / `endDate` in the meta); the page says so.

## Monsoon 2026 (archived)

The Monsoon 2026 site is served through the semester switch (`?sem=m26`). Its data —
`js/data.js`, `js/syllabi.js`, the M26 PDFs and `scripts/validate.js` — and
the last Monsoon version of the pages is commit `76e2a81`. The builder code
(`js/timetable.js`, `js/ics.js`) is shared and now reads its dates and texts
from the data's `meta`. The sections below describe that Monsoon pipeline.

## Running locally

Any static file server works. For example:

```bash
python -m http.server 8321
# then open http://localhost:8321
```

Opening `index.html` directly from disk (`file://`) also works, because the
data is shipped as plain `<script>` files rather than fetched.

## Where the data comes from

All data is derived from the three official PDFs (kept in the repo root):

| PDF | Used for |
| --- | --- |
| `CourseOfferings-M26-V5.pdf` | courses, credits, faculty, programme cores |
| `Consolidated Lecture Time Table_M26.pdf` | weekly slot for each course |
| `Courses-Syllabus_M26-V1.pdf` | verbatim syllabus text |
| `CourseOfferings-S27-V3.pdf` | Spring 2027 courses, credits, faculty, programme cores |
| `Lecture-Timetable_S27-V6.pdf` | Spring 2027 weekly slot for each course |
| `Courses-Syllabus_S27-V3.pdf` | Spring 2027 syllabus: course details |
| `Courses-Syllabus_S26-V1.pdf` | Spring 2026 syllabus: stand-in for courses missing from S27, and the Spring 2026 faculty |

Generated / curated files:

- `js/data.js` — curated courses, categories, programmes and the timetable
  slot for each course.
- `js/syllabi.js` — generated verbatim syllabus text, keyed by course code.

## Updating when a new PDF version is published

1. Drop the new PDF(s) in the repo root and run
   `python scripts/extract_pdfs.py` to regenerate `data/raw/*.txt`. The old
   raw text is committed, so `git diff data/raw/` shows exactly what the
   university changed.
2. If the syllabus PDF changed, run `python scripts/build_syllabi.py` to
   regenerate `js/syllabi.js`. It reports any titles it could not map to a
   course code.
3. If offerings/timetable changed, apply the diff to `js/data.js` by hand
   (course names in the timetable grid often differ from the offerings names).
4. Run `node scripts/validate.js` — it must exit 0. It cross-checks every
   timetable grid cell against the curated data, so a silently moved slot is
   caught. Genuine grid anomalies live in `KNOWN_ANOMALIES` with a reason.

## Data conventions

- Meetings are stored per explicit day (`"Mon1 Thu1"`), because the official
  grid has real asymmetries (e.g. Introduction to Linguistics-1 meets
  Mon + Fri, not Mon + Thu).
- Clash rule: same day + same period + overlapping halves. Two H1/H2 courses
  sharing a slot do **not** clash.
- Programmes list only their fixed cores plus a normal credit load. Elective
  requirements (HSS / Science / Maths / Bouquet / ECE Star & Stream counts)
  are graduation-level, not per-semester, so they are intentionally not
  enforced here. **The Star / Stream elective rules in particular are
  involved — read the official documents before registering.**
- Course descriptions shown in the UI come verbatim from the syllabus PDF.

## Known document facts (not bugs)

- A handful of offered courses have no entry in the syllabus PDF; the detail
  view says so explicitly.
- The syllabus PDF contains a few courses not offered this semester
  (Causal Inference, Design for Testability, Neuroinformatics, Quantum
  Materials & Devices) — harmless.
- `Thu 08:30 "Computer Aided Drug Design"` in the grid is a duplication (CADD
  is a 10:05 course) — whitelisted in the validator.

## ICS export

Weekly recurring events from **1 Aug 2026**, `TZID=Asia/Kolkata`, through the
final teaching day **19 Nov 2026**.
