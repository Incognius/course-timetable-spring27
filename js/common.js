// Shared helpers for both pages. Depends on js/data.js (window.COURSE_DATA)
// and js/syllabi.js (window.SYLLABI).

(function () {
  "use strict";
  var D = window.COURSE_DATA;

  var DAY_ORDER = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  // From the offerings doc legend (MA-Maths; CS-Comp Sci; EC-Electronics;
  // CG-Cognitive Science; HS-Human Sci; SC-Science; CL-Compu. Linguistics),
  // extended with the code prefixes the doc uses but doesn't gloss.
  var AREA_LABELS = {
    CS: "Computer Science",
    EC: "Electronics",
    MA: "Mathematics",
    SC: "Science",
    HS: "Human Sciences",
    CG: "Cognitive Science",
    CL: "Computational Linguistics",
    CE: "Civil / Structural Engineering",
    GS: "Geospatial Sciences",
    PD: "Product Design & Management",
    OC: "Institute-wide (Arts / Sports / Value Ed)",
    OE: "Open Elective (no area code yet)"
  };

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function periodTime(n) {
    var p = D.periods[n - 1];
    return p.start + "–" + p.end;
  }

  // "Mon/Thu 08:30-09:55" style summary for a section's meetings
  function meetingsText(meetings) {
    if (!meetings || !meetings.length) return "No scheduled slot";
    var byPeriod = {};
    meetings.forEach(function (m) {
      (byPeriod[m.period] = byPeriod[m.period] || []).push(m.day);
    });
    return Object.keys(byPeriod).sort().map(function (p) {
      var days = byPeriod[p].sort(function (a, b) {
        return DAY_ORDER.indexOf(a) - DAY_ORDER.indexOf(b);
      });
      return days.join("/") + " " + periodTime(parseInt(p, 10));
    }).join(", ");
  }

  // H1 and H2 do not overlap; every other combination does.
  function halvesOverlap(a, b) {
    if ((a === "H1" && b === "H2") || (a === "H2" && b === "H1")) return false;
    return true;
  }

  function categoryLabel(id) {
    return D.categories[id] ? D.categories[id].label : id;
  }

  function courseInAnyCategory(course, cats) {
    if (!cats || !cats.length) return false;
    return course.categories.some(function (c) { return cats.indexOf(c) !== -1; });
  }

  // ---- short names ("mlns", "smai", "dvd", "pois", "tkhs1") ----
  // Built from the course name's initials, so no list needs maintaining.
  // Several spellings are generated for each course, and a query matches
  // if it equals or starts one of them:
  //   - with and without small words (of, and, in, for, ...): PoIS / PIS
  //   - acronyms inside the name kept whole or as one letter: SMAI / DVD
  //   - without a leading "Introduction to" / "Topics in" / ...: SSP, RL
  //   - roman numerals as digits: Science II -> s2, TKHS-I -> tkhs1
  var SMALL_WORDS = /^(a|an|and|the|of|in|on|for|to|with|at|by|from|vs|via|into)$/;
  var LEAD_WORDS = /^(introduction|intro|topics|advanced|advances|fundamentals|foundations|principles|basics|special)$/;
  var ROMAN = { i: "1", ii: "2", iii: "3", iv: "4", v: "5", vi: "6" };

  function cleanName(name) {
    return String(name || "").replace(/\([^)]*\)/g, " "); // "(H1)", "(Section A, B&C)"
  }

  function shortNames(name) {
    var words = cleanName(name).split(/[^A-Za-z0-9]+/).filter(Boolean);
    var out = {};
    function build(ws, capsWhole, keepSmall) {
      return ws.filter(function (w) { return keepSmall || !SMALL_WORDS.test(w.toLowerCase()); })
        .map(function (w) {
          var lw = w.toLowerCase();
          if (ROMAN[lw] && w === w.toUpperCase()) return ROMAN[lw];
          if (/^\d+$/.test(w)) return w;
          if (capsWhole && /^[A-Z][A-Za-z]*[A-Z]$/.test(w)) return lw; // AI, NLP, VLSI, IoT
          return lw[0];
        }).join("");
    }
    var sets = [words];
    if (words.length > 1 && LEAD_WORDS.test(words[0].toLowerCase())) sets.push(words.slice(1));
    sets.forEach(function (ws) {
      [false, true].forEach(function (capsWhole) {
        [false, true].forEach(function (keepSmall) {
          var a = build(ws, capsWhole, keepSmall);
          if (a.length >= 2) out[a] = true;
        });
      });
    });
    return Object.keys(out);
  }

  var shortCache = {};
  function shortNamesOf(course) {
    var k = course.code + "|" + course.name;
    return shortCache[k] || (shortCache[k] = shortNames(course.name));
  }

  // "Science II" also matches "science 2".
  function numeralsToDigits(s) {
    return s.replace(/\b(i{1,3}|iv|vi?)\b/g, function (m) { return ROMAN[m]; });
  }

  // How well a course matches a search: 0 = its short name exactly,
  // 1 = code or the start of a short name, 2 = text match, -1 = no match.
  // Search tolerates punctuation in course codes: "cs7403", "cs7.403" and
  // "CS 7.403" all match CS7.403.
  function queryRank(course, q) {
    q = String(q || "").trim().toLowerCase();
    if (!q) return 2;
    var qCode = q.replace(/[^a-z0-9]/g, "");
    if (qCode.length >= 2) {
      var names = shortNamesOf(course);
      if (names.indexOf(qCode) !== -1) return 0;
      if (names.some(function (a) { return a.indexOf(qCode) === 0; })) return 1;
    }
    if (qCode && course.code.toLowerCase().replace(/[^a-z0-9]/g, "").indexOf(qCode) !== -1) return 1;
    var hay = (course.code + " " + course.name + " " + course.faculty.join(" ")).toLowerCase();
    if (hay.indexOf(q) !== -1) return 2;
    if (numeralsToDigits(hay).indexOf(numeralsToDigits(q)) !== -1) return 2;
    return -1;
  }

  function matchesQuery(course, q) { return queryRank(course, q) !== -1; }

  // Sort codes for a search: best matches first, then by code.
  function sortByQuery(codes, q) {
    var rank = {};
    codes.forEach(function (code) { rank[code] = queryRank(D.courses[code], q); });
    return codes.sort(function (a, b) {
      return rank[a] - rank[b] || (a < b ? -1 : a > b ? 1 : 0);
    });
  }

  // ---- theme toggle (system default; explicit choice persisted) ----
  function initThemeToggle(btn) {
    function current() {
      var forced = document.documentElement.getAttribute("data-theme");
      if (forced) return forced;
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    function label() {
      btn.textContent = current() === "dark" ? "Light mode" : "Dark mode";
    }
    btn.addEventListener("click", function () {
      var next = current() === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try { localStorage.setItem("m26-theme", next); } catch (e) { /* storage blocked */ }
      label();
    });
    label();
  }

  // Programmes that require this course as core
  function requiredBy(code) {
    return Object.keys(D.programmes).filter(function (pid) {
      return D.programmes[pid].required.indexOf(code) !== -1;
    }).map(function (pid) { return D.programmes[pid].label; });
  }

  // ---- faculty change between a course and an older syllabus record ----
  // Names in the docs are spelled inconsistently ("Gowtham Kurii", "S. BAPI
  // RAJU", "R C Prasad" vs "Ramachandra Prasad"), so people are matched
  // loosely. Returns {before, added, removed} or null when nothing changed
  // or the old record has no usable faculty.
  var NOT_A_PERSON = /^(tbd|ips|lvpei|guest faculty|guest speakers?|director.*|hsrc.*)$/;

  function people(str) {
    return String(str || "")
      .replace(/\([^)]*\)/g, " ")
      .split(/\s*(?:\+|,|&|\band\b)\s*/i)
      .map(function (p) {
        return p.toLowerCase().replace(/\b(dr|prof|mr|ms|mrs)\b\.?/g, " ")
          .replace(/\./g, " ").replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
      })
      .filter(function (p) { return p && !NOT_A_PERSON.test(p); })
      .map(function (p) {
        var toks = p.split(" ");
        return { toks: toks, words: toks.filter(function (t) { return t.length > 1; }) };
      })
      .filter(function (p) { return p.words.length; });
  }

  // Similarity of two words: 1 - edit distance / longer length.
  function close(a, b) {
    if (a === b) return true;
    if (Math.abs(a.length - b.length) > 2) return false;
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      for (j = 1; j <= b.length; j++)
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return 1 - prev[b.length] / Math.max(a.length, b.length) >= 0.75;
  }

  function samePerson(x, y) {
    if (close(x.words.join(""), y.words.join(""))) return true;
    var xs = x.words.slice().sort().join(" "), ys = y.words.slice().sort().join(" ");
    if (xs === ys) return true;
    var xw = x.words, yw = y.words;
    // Same first name; surnames agree, or one side abbreviates/omits it.
    if (close(xw[0], yw[0])) {
      if (xw.length === 1 || yw.length === 1) return true;
      return xw.slice(1).some(function (a) {
        return yw.slice(1).some(function (b) { return close(a, b); });
      });
    }
    // Same surname and the same first initial ("R C Prasad" / "Ramachandra Prasad").
    return close(xw[xw.length - 1], yw[yw.length - 1]) && x.toks[0][0] === y.toks[0][0];
  }

  function facultyChange(courseFaculty, oldFaculty) {
    var now = people(courseFaculty.join(" + ")), then = people(oldFaculty);
    if (!then.length || !now.length) return null;
    function missingFrom(list) {
      return function (p) { return !list.some(function (q) { return samePerson(p, q); }); };
    }
    var addedIdx = now.map(missingFrom(then)), removedIdx = then.map(missingFrom(now));
    if (addedIdx.indexOf(true) === -1 && removedIdx.indexOf(true) === -1) return null;
    return { before: oldFaculty };
  }

  // Syllabus record for a course code. "SC1.111b" falls back to "SC1.111" and
  // then "SC1.111a": a section's syllabus is shared with its sibling section.
  function syllabusFor(store, code) {
    if (!store) return null;
    var base = code.replace(/[ab]$/, "");
    return store[code] || store[base] || store[base + "a"] || null;
  }

  // ---- semester switch (see js/semester.js) ----
  // Renders the Spring / Monsoon toggle into `el`, names the page after the
  // chosen semester, and keeps the tab links on that semester.
  function initSemesterSwitch(el, pageName) {
    var S = window.SEMESTER;
    if (!S) return;
    var title = document.getElementById("site-title");
    if (title) title.textContent = "IIIT-H " + S.label;
    if (pageName) document.title = pageName + " — " + S.label;
    if (!S.isDefault) {
      Array.prototype.forEach.call(document.querySelectorAll("nav.tabs a"), function (a) {
        a.setAttribute("href", a.getAttribute("href").split("?")[0] + "?sem=" + S.id);
      });
    }
    if (!el) return;
    el.innerHTML = S.all.map(function (s) {
      return '<button type="button" data-sem="' + esc(s.id) + '"' +
        (s.id === S.id ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"') + ">" +
        esc(s.label) + "</button>";
    }).join("");
    el.addEventListener("click", function (e) {
      var b = e.target.closest("button[data-sem]");
      if (b) S.choose(b.getAttribute("data-sem"));
    });
  }

  window.APP = {
    D: D,
    SYLLABI: window.SYLLABI || {},
    DAY_ORDER: DAY_ORDER,
    AREA_LABELS: AREA_LABELS,
    matchesQuery: matchesQuery,
    queryRank: queryRank,
    sortByQuery: sortByQuery,
    shortNames: shortNames,
    initThemeToggle: initThemeToggle,
    initSemesterSwitch: initSemesterSwitch,
    esc: esc,
    periodTime: periodTime,
    meetingsText: meetingsText,
    halvesOverlap: halvesOverlap,
    categoryLabel: categoryLabel,
    courseInAnyCategory: courseInAnyCategory,
    requiredBy: requiredBy,
    facultyChange: facultyChange,
    syllabusFor: syllabusFor
  };
})();
