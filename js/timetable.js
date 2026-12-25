// Timetable builder: pick a programme (cores auto-fill, sections resolved to
// avoid clashes), then freely add electives — no per-semester slot rules, only
// a credit counter with an overload indicator. Drag a course onto the grid to
// add it. Selection persists in localStorage.

(function () {
  "use strict";
  var A = window.APP, D = A.D, esc = A.esc;
  var $ = function (id) { return document.getElementById(id); };

  // One saved selection per semester.
  var STORE_KEY = D.meta.storeKey || "selection-v1";

  document.getElementById("meta-line").textContent =
    D.meta.semester + " · Offerings " + D.meta.offeringsVersion +
    (D.meta.timetableVersion ? " · Timetable " + D.meta.timetableVersion : "");
  if (D.meta.calendarNote && $("ics-note")) $("ics-note").textContent = D.meta.calendarNote;
  A.initThemeToggle($("theme-toggle"));
  A.initSemesterSwitch($("sem-toggle"), "Timetable");

  /* ---------- state ---------- */
  var state = load() || {};
  state.programme = state.programme || "";
  state.courses = state.courses || [];       // [{code, sectionLabel}]
  state.lastSelected = state.lastSelected || null; // the course in the preview pane
  state.pinned = state.pinned || [];               // courses kept open side by side
  // Drop anything saved under a code the current data no longer has (codes
  // change between document versions, e.g. "New" courses getting real codes).
  state.courses = state.courses.filter(function (s) { return s && D.courses[s.code]; });
  if (state.lastSelected && !D.courses[state.lastSelected]) state.lastSelected = null;
  state.pinned = state.pinned.filter(function (code) { return D.courses[code]; });
  if (state.programme && !D.programmes[state.programme]) state.programme = "";

  function load() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)); }
    catch (e) { return null; }
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* storage blocked: works for this visit */ }
  }

  function selected(code) {
    return state.courses.find(function (s) { return s.code === code; }) || null;
  }

  function sectionOf(sel) {
    var c = D.courses[sel.code];
    if (!c.sections.length) return null;
    return c.sections.find(function (s) { return s.label === sel.sectionLabel; }) || c.sections[0];
  }

  /* ---------- clash computation ---------- */
  function occupancy() {
    var cells = {};
    state.courses.forEach(function (sel) {
      var sec = sectionOf(sel);
      if (!sec) return;
      sec.meetings.forEach(function (m) {
        var key = m.day + m.period;
        (cells[key] = cells[key] || []).push(sel);
      });
    });
    var clashCells = {};
    Object.keys(cells).forEach(function (key) {
      var list = cells[key];
      for (var i = 0; i < list.length; i++)
        for (var j = i + 1; j < list.length; j++) {
          var a = D.courses[list[i].code], b = D.courses[list[j].code];
          if (A.halvesOverlap(a.half, b.half)) clashCells[key] = true;
        }
    });
    return { cells: cells, clashCells: clashCells };
  }

  function sectionClashes(code, sec) {
    var c = D.courses[code];
    var occ = occupancy().cells;
    return sec.meetings.some(function (m) {
      var others = occ[m.day + m.period] || [];
      return others.some(function (o) {
        if (o.code === code) return false;
        return A.halvesOverlap(c.half, D.courses[o.code].half);
      });
    });
  }

  // First section that doesn't clash with the current selection (dual-degree
  // cohorts are split across sections A/B precisely so this works out);
  // falls back to the first section.
  function bestSection(code) {
    var c = D.courses[code];
    if (!c.sections.length) return null;
    for (var i = 0; i < c.sections.length; i++)
      if (!sectionClashes(code, c.sections[i])) return c.sections[i].label;
    return c.sections[0].label;
  }

  function wouldClash(code) {
    var c = D.courses[code];
    if (!c.sections.length) return false;
    return c.sections.every(function (s) { return sectionClashes(code, s); });
  }

  /* ---------- programme select ---------- */
  var progSel = $("prog-select");
  Object.keys(D.programmes).forEach(function (pid) {
    var o = document.createElement("option");
    o.value = pid;
    o.textContent = D.programmes[pid].label;
    progSel.appendChild(o);
  });
  progSel.value = state.programme || "";
  progSel.addEventListener("change", function () {
    // wipe the previous programme's auto-added cores before adding the new ones
    var prev = state.programme;
    if (prev && D.programmes[prev]) {
      var prevReq = D.programmes[prev].required;
      state.courses = state.courses.filter(function (s) {
        return prevReq.indexOf(s.code) === -1;
      });
      if (prevReq.indexOf(state.lastSelected) !== -1) state.lastSelected = null;
    }
    state.programme = progSel.value;
    if (state.programme) addRequired(state.programme);
    save();
    renderAll();
  });

  function addRequired(pid) {
    var req = D.programmes[pid].required
      .map(function (code) { return D.courses[code]; })
      .filter(Boolean);
    // fix single-section courses on the grid first, then resolve the
    // multi-section ones (Discrete Structures A/B etc.) around them
    req.sort(function (a, b) { return (a.sections.length > 1) - (b.sections.length > 1); });
    req.forEach(function (c) {
      if (selected(c.code)) return;
      state.courses.push({ code: c.code, sectionLabel: bestSection(c.code) });
    });
  }

  /* ---------- course picker ---------- */
  var pickSearch = $("pick-search"), pickFilter = $("pick-filter"), pickList = $("pick-list");
  pickSearch.addEventListener("input", renderPicker);
  pickFilter.addEventListener("change", renderPicker);

  // category filter options
  (function () {
    var groups = {};
    Object.keys(D.categories).forEach(function (id) {
      var g = D.categories[id].group;
      (groups[g] = groups[g] || []).push(id);
    });
    Object.keys(groups).forEach(function (g) {
      var og = document.createElement("optgroup");
      og.label = g;
      groups[g].forEach(function (id) {
        var o = document.createElement("option");
        o.value = id;
        o.textContent = D.categories[id].label;
        og.appendChild(o);
      });
      pickFilter.appendChild(og);
    });
  })();

  function renderPicker() {
    var q = pickSearch.value;
    var cat = pickFilter.value;
    var codes = Object.keys(D.courses).filter(function (code) {
      var c = D.courses[code];
      if (cat === "noncourse") {
        if (!c.nonCourse) return false;
      } else {
        if (c.nonCourse && !selected(code)) return false;
        if (cat && c.categories.indexOf(cat) === -1) return false;
      }
      return A.matchesQuery(c, q);
    });
    A.sortByQuery(codes, q);

    pickList.innerHTML = codes.map(function (code) {
      var c = D.courses[code];
      var sel = selected(code);
      var clash = !sel && wouldClash(code);
      var slotTxt = c.sections.length
        ? A.meetingsText(c.sections[0].meetings)
        : "No grid slot";
      var cls = "pick-row" + (sel ? " selected" : "") + (clash ? " clashing" : "");
      return (
        '<div class="' + cls + '" draggable="true" data-code="' + esc(code) + '">' +
        '<div class="top"><span class="code">' + esc(code) + "</span>" +
        '<span class="code">' + esc(c.ltpc) +
        '<button class="peek" type="button" data-peek="' + esc(code) + '" title="Show details without adding">Details</button>' +
        "</span></div>" +
        "<div>" + esc(c.name) + "</div>" +
        '<div class="slot">' + esc(slotTxt) +
        (c.half ? " · " + esc(c.half) : "") + "</div>" +
        (clash ? '<div class="warn">Clashes with your selection</div>' : "") +
        (sel && c.sections.length > 1
          ? '<div class="sec-choice">' + sectionButtons(code, sel) + "</div>" : "") +
        "</div>"
      );
    }).join("");
  }

  function sectionButtons(code, sel) {
    return D.courses[code].sections.map(function (s) {
      var active = sel.sectionLabel === s.label;
      return '<button data-sec="' + esc(s.label) + '" data-code="' + esc(code) + '"' +
        ' class="' + (active ? "on" : "") + '">Sec ' + esc(s.label) + "</button>";
    }).join("");
  }

  pickList.addEventListener("click", function (e) {
    var secBtn = e.target.closest("button[data-sec]");
    if (secBtn) {
      var sel = selected(secBtn.getAttribute("data-code"));
      if (sel) { sel.sectionLabel = secBtn.getAttribute("data-sec"); save(); renderAll(); }
      e.stopPropagation();
      return;
    }
    var peek = e.target.closest("button[data-peek]");
    if (peek) { preview(peek.getAttribute("data-peek")); e.stopPropagation(); return; }
    var row = e.target.closest(".pick-row");
    if (!row) return;
    toggleCourse(row.getAttribute("data-code"));
  });

  function addCourse(code) {
    if (selected(code) || !D.courses[code]) return;
    state.courses.push({ code: code, sectionLabel: bestSection(code) });
    state.lastSelected = code;
    save();
    renderAll();
  }

  function removeCourse(code) {
    state.courses = state.courses.filter(function (s) { return s.code !== code; });
    save();
    renderAll();
  }

  function toggleCourse(code) {
    if (selected(code)) removeCourse(code);
    else addCourse(code);
  }

  /* ---------- drag & drop onto the grid ---------- */
  pickList.addEventListener("dragstart", function (e) {
    var row = e.target.closest(".pick-row");
    if (!row) return;
    e.dataTransfer.setData("text/plain", row.getAttribute("data-code"));
    e.dataTransfer.effectAllowed = "copy";
    row.classList.add("dragging");
  });
  pickList.addEventListener("dragend", function (e) {
    var row = e.target.closest(".pick-row");
    if (row) row.classList.remove("dragging");
  });
  var gridWrap = document.querySelector(".grid-wrap");
  gridWrap.addEventListener("dragover", function (e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  });
  gridWrap.addEventListener("drop", function (e) {
    e.preventDefault();
    var code = e.dataTransfer.getData("text/plain");
    if (code) addCourse(code);
  });

  /* ---------- weekly grid: days as rows, periods as columns ---------- */
  function renderGrid() {
    var occ = occupancy();
    var html = "<thead><tr><th class=\"day\"></th>" +
      D.periods.map(function (p) {
        return "<th>" + p.start + "–" + p.end + "</th>";
      }).join("") + "</tr></thead><tbody>";
    A.DAY_ORDER.forEach(function (day) {
      html += '<tr><th class="day">' + day + "</th>";
      D.periods.forEach(function (p) {
        var key = day + p.n;
        var evs = occ.cells[key] || [];
        var cls = "cell" + (occ.clashCells[key] ? " clash" : "");
        html += '<td class="' + cls + '">' + evs.map(function (sel) {
          var c = D.courses[sel.code];
          var sub = [];
          if (sel.sectionLabel) sub.push("Sec " + sel.sectionLabel);
          if (c.half) sub.push(c.half);
          var shown = state.pinned.indexOf(sel.code) !== -1 ? " pinned" :
            sel.code === state.lastSelected ? " previewed" : "";
          return '<div class="ev' + shown + '" data-code="' + esc(sel.code) + '"' +
            ' title="Click: show details · Double-click: pin to compare">' + esc(shorten(c.name)) +
            (sub.length ? '<div class="sub2">' + esc(sub.join(" · ")) + "</div>" : "") +
            "</div>";
        }).join("") + "</td>";
      });
      html += "</tr>";
    });
    html += "</tbody>";
    $("tt-table").innerHTML = html;

    var nClash = Object.keys(occ.clashCells).length;
    var banner = $("clash-banner");
    if (nClash) {
      var names = {};
      Object.keys(occ.clashCells).forEach(function (key) {
        (occ.cells[key] || []).forEach(function (sel) {
          names[D.courses[sel.code].name] = true;
        });
      });
      banner.textContent = "Clash in " + nClash + " slot" + (nClash > 1 ? "s" : "") +
        ": " + Object.keys(names).sort().join(" · ");
      banner.classList.add("visible");
    } else {
      banner.classList.remove("visible");
    }
  }

  function shorten(name) {
    return name.length > 40 ? name.slice(0, 38) + "…" : name;
  }

  /* ---------- side panel: credits + selected list ---------- */
  function renderSide() {
    var prog = state.programme ? D.programmes[state.programme] : null;
    $("side-prog").textContent = prog ? prog.label : "No programme selected";
    $("grid-title").textContent = prog ? prog.label : "";

    var total = 0;
    state.courses.forEach(function (sel) {
      var c = D.courses[sel.code];
      if (c && c.credits) total += c.credits;
    });
    var line = "<strong>" + total + "</strong> credits selected";
    if (prog) {
      line += " · normal load " + esc(prog.totalCredits);
      var nums = String(prog.totalCredits).match(/\d+/g) || [];
      var max = nums.length ? Math.max.apply(null, nums.map(Number)) : null;
      if (max && total > max) {
        line += ' · <span style="color:var(--clash);font-weight:600">overloading by ' +
          (total - max) + "</span>";
      }
    }
    $("side-credits").innerHTML = line;

    $("sel-list").innerHTML = state.courses.slice().sort(function (a, b) {
      return D.courses[a.code].name < D.courses[b.code].name ? -1 : 1;
    }).map(function (sel) {
      var c = D.courses[sel.code];
      var noslot = !c.sections.length;
      var extra = [];
      if (sel.sectionLabel) extra.push("Sec " + sel.sectionLabel);
      extra.push(c.credits != null ? c.credits + " cr" : c.ltpc);
      return '<div class="sel-row' + (noslot ? " noslot" : "") + '">' +
        '<span class="nm" data-code="' + esc(sel.code) + '" title="Click: show details · Double-click: pin to compare">' + esc(c.name) +
        ' <span style="color:var(--text-dim);font-size:0.7rem">(' + esc(extra.join(", ")) + ")</span></span>" +
        '<button class="rm" data-code="' + esc(sel.code) + '" title="Remove">×</button>' +
        "</div>";
    }).join("") || '<div style="font-size:0.78rem;color:var(--text-dim)">Nothing selected yet.</div>';
  }

  $("sel-list").addEventListener("click", function (e) {
    var btn = e.target.closest("button.rm");
    if (btn) { removeCourse(btn.getAttribute("data-code")); return; }
    var nm = e.target.closest(".nm[data-code]");
    if (nm) preview(nm.getAttribute("data-code"));
  });
  $("sel-list").addEventListener("dblclick", function (e) {
    var nm = e.target.closest(".nm[data-code]");
    if (nm) pin(nm.getAttribute("data-code"));
  });

  /* ---------- course details: preview pane + pinned panes ----------
     Click a course (grid block, selected list, or "Details" in the list) to
     show it in the preview pane; double-click it, or press Pin, to keep it
     open. Pinned panes sit side by side for comparing; × closes one. */
  function preview(code) {
    if (!D.courses[code]) return;
    state.lastSelected = code;
    save();
    markGrid();
    renderDetail();
    flash(code);
  }

  function pin(code) {
    if (!D.courses[code]) return;
    if (state.pinned.indexOf(code) === -1) state.pinned.push(code);
    if (state.lastSelected === code) state.lastSelected = null;
    save();
    markGrid();
    renderDetail();
    flash(code);
  }

  function closePane(code) {
    state.pinned = state.pinned.filter(function (c) { return c !== code; });
    if (state.lastSelected === code) state.lastSelected = null;
    save();
    markGrid();
    renderDetail();
  }

  // Mark the grid blocks shown below, in place: re-rendering the grid between
  // the two clicks of a double-click would swallow the double-click.
  function markGrid() {
    Array.prototype.forEach.call(document.querySelectorAll("#tt-table .ev[data-code]"), function (el) {
      var code = el.getAttribute("data-code");
      var pinned = state.pinned.indexOf(code) !== -1;
      el.classList.toggle("pinned", pinned);
      el.classList.toggle("previewed", !pinned && code === state.lastSelected);
    });
  }

  // bring a pane into view and blink it, so the click visibly did something
  function flash(code) {
    var pane = document.querySelector('.pane[data-code="' + code + '"]');
    if (!pane) return;
    pane.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
    pane.classList.remove("flash");
    void pane.offsetWidth;
    pane.classList.add("flash");
  }

  function sylBlock(title, body, open) {
    if (!body) return "";
    return "<details" + (open ? " open" : "") + "><summary>" + esc(title) + "</summary>" +
      '<div class="syl">' + esc(body) + "</div></details>";
  }

  function paneHtml(code, pinned) {
    var c = D.courses[code];
    var sel = selected(code);
    // This semester's syllabus; else the previous offering's as a marked stand-in.
    var prev = A.syllabusFor(window.SYLLABI_S26, code);
    var cur = A.syllabusFor(A.SYLLABI, code);
    var syl = cur || prev;
    var standIn = !cur && !!prev;
    var fc = prev && prev.faculty ? A.facultyChange(c.faculty, prev.faculty) : null;
    var src = D.meta.prevSource || "last offering";
    var schedule = c.sections.map(function (s) {
      return (s.label ? "Sec " + s.label + ": " : "") + A.meetingsText(s.meetings);
    }).join(" · ") || D.meta.scheduleMissing || "No scheduled slot on the lecture grid";
    var clash = !sel && wouldClash(code);

    var html =
      '<div class="pane' + (pinned ? " is-pinned" : " is-preview") + '" data-code="' + esc(code) + '">' +
      '<div class="pane-bar">' +
      '<span class="pane-tag">' + (pinned ? "Pinned" : "Preview") + "</span>" +
      (pinned ? "" : '<button class="pane-btn" type="button" data-pin="' + esc(code) + '" title="Keep this open to compare">Pin</button>') +
      '<button class="pane-btn" type="button" data-toggle="' + esc(code) + '" title="' +
        (sel ? "Remove from your timetable" : "Add to your timetable") + '">' + (sel ? "Remove" : "+ Add") + "</button>" +
      '<button class="pane-x" type="button" data-close="' + esc(code) + '" aria-label="Close">×</button>' +
      "</div>" +
      '<h3 class="pane-title">' + esc(c.name) + "</h3>" +
      '<div class="pane-sub">' + esc(c.code) + " · " + esc(c.ltpc) +
      (c.credits != null ? " · " + c.credits + " credits" : "") + (c.half ? " · " + esc(c.half) : "") + "</div>" +
      '<dl class="pane-facts">' +
      "<dt>Faculty</dt><dd>" + esc(c.faculty.join(", ") || "—") + "</dd>" +
      "<dt>Slot</dt><dd>" + esc(schedule) +
      (clash ? ' <span class="pane-warn">clashes with your selection</span>' : "") + "</dd>" +
      (c.categories.length ? "<dt>Counts as</dt><dd>" + esc(c.categories.map(A.categoryLabel).join(", ")) + "</dd>" : "") +
      (c.cap ? "<dt>Seat cap</dt><dd>" + esc(c.cap) + "</dd>" : "") +
      (c.note ? "<dt>Note</dt><dd>" + esc(c.note) + "</dd>" : "") +
      "</dl>" +
      (fc ? '<div class="fac-change"><strong>Faculty changed since ' + esc(src) + ".</strong> " +
        esc(src) + ": " + esc(fc.before) + "</div>" : "");
    if (syl) {
      if (standIn && D.meta.standInNote) html += '<div class="syl-note">' + esc(D.meta.standInNote) + "</div>";
      html += sylBlock("Prerequisites", syl.prerequisites, true) +
              sylBlock("Course outcomes", syl.outcomes, true) +
              sylBlock("Assessment", syl.assessment, true) +
              (sylBlock("Detailed syllabus", syl.topics, false) ||
               (syl.raw ? sylBlock("Syllabus (as published)", syl.raw, false) : ""));
    } else {
      html += '<p class="missing">' + esc(D.meta.syllabusMissing || "No syllabus available.") + "</p>";
    }
    return html + "</div>";
  }

  function renderDetail() {
    var card = $("detail-card");
    var codes = state.pinned.slice();
    var prevCode = state.lastSelected;
    var showPreview = prevCode && D.courses[prevCode] && codes.indexOf(prevCode) === -1;
    $("cmp-clear").hidden = codes.length + (showPreview ? 1 : 0) < 2;
    if (!codes.length && !showPreview) {
      card.className = "detail-card empty";
      card.innerHTML = '<div class="placeholder">Click a course on the timetable, in your list, or ' +
        '"Details" in the course list to see it here. Double-click (or Pin) to keep it open ' +
        "and compare courses side by side.</div>";
      return;
    }
    card.className = "detail-card";
    card.innerHTML = codes.map(function (code) { return paneHtml(code, true); }).join("") +
      (showPreview ? paneHtml(prevCode, false) : "");
  }

  $("detail-card").addEventListener("click", function (e) {
    var b;
    if ((b = e.target.closest("[data-pin]"))) pin(b.getAttribute("data-pin"));
    else if ((b = e.target.closest("[data-close]"))) closePane(b.getAttribute("data-close"));
    else if ((b = e.target.closest("[data-toggle]"))) {
      var code = b.getAttribute("data-toggle");
      var keepPreview = state.lastSelected;
      toggleCourse(code);
      // adding a course normally previews it; keep the panes as they were
      if (state.lastSelected !== keepPreview && selected(code)) { state.lastSelected = keepPreview; save(); renderAll(); }
    }
  });
  $("cmp-clear").addEventListener("click", function () {
    state.pinned = [];
    state.lastSelected = null;
    save();
    markGrid();
    renderDetail();
  });

  // grid blocks: click = preview, double-click = pin
  $("tt-table").addEventListener("click", function (e) {
    var ev = e.target.closest(".ev[data-code]");
    if (ev) preview(ev.getAttribute("data-code"));
  });
  $("tt-table").addEventListener("dblclick", function (e) {
    var ev = e.target.closest(".ev[data-code]");
    if (ev) { pin(ev.getAttribute("data-code")); window.getSelection && window.getSelection().removeAllRanges(); }
  });

  /* ---------- toolbar ---------- */
  $("btn-reset").addEventListener("click", function () {
    state.courses = [];
    state.lastSelected = null;
    if (state.programme) addRequired(state.programme);
    save();
    renderAll();
  });
  $("btn-ics").addEventListener("click", function () {
    if ($("btn-ics").disabled) return;
    window.ICS.download(state.courses, D.meta.icsFile || "timetable.ics");
  });

  // Image / PDF export of the grid (js/export.js).
  function exportInfo() {
    var prog = state.programme ? D.programmes[state.programme] : null;
    var sem = (window.SEMESTER && window.SEMESTER.label) || D.meta.semester;
    var src = ["Offerings " + D.meta.offeringsVersion];
    if (D.meta.timetableVersion) src.push("Timetable " + D.meta.timetableVersion);
    var url = /^https?:/.test(location.protocol) ? location.origin + location.pathname.replace(/[^/]*$/, "") : "";
    return {
      title: sem + " timetable" + (prog ? " · " + prog.label : ""),
      subtitle: D.meta.semester + " · " + src.join(" · ") +
        " · H1/H2 half-semester courses sharing a slot do not clash",
      footer: "Made with " + (url || "the course timetable site") + " · check the official documents before registering"
    };
  }
  function exportName() {
    return (D.meta.icsFile || "timetable.ics").replace(/\.ics$/, "");
  }
  $("btn-export").addEventListener("click", function () {
    if (!$("btn-export").disabled) window.TT_EXPORT.open(state.courses, exportInfo(), exportName());
  });

  function renderAll() {
    renderPicker();
    renderGrid();
    renderSide();
    renderDetail();
    var anySlot = state.courses.some(function (sel) {
      return D.courses[sel.code] && D.courses[sel.code].sections.length;
    });
    $("btn-ics").disabled = $("btn-export").disabled = !anySlot;
  }

  renderAll();
})();
