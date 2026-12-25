// Semester switch. Each semester is a self-contained data set (courses,
// timetable slots, syllabi); this picks one and loads its data files before
// the shared page code (common.js, dashboard.js / timetable.js) runs.
//
// Choice order: ?sem=<id> in the URL, then the last choice saved in this
// browser, then DEFAULT. The header toggle (APP.initSemesterSwitch) saves the
// choice and reloads with ?sem=<id>.
//
// Data files are written with document.write so they load synchronously, in
// order, exactly like plain <script> tags (works over file:// too).

(function () {
  "use strict";

  var SEMESTERS = {
    s27: {
      label: "Spring 2027",
      // syllabi-s26.js: fallback syllabus + "faculty changed" baseline
      scripts: ["js/data-s27.js", "js/syllabi-s27.js", "js/syllabi-s26.js"]
    },
    m26: {
      label: "Monsoon 2026",
      scripts: ["js/data.js", "js/syllabi.js"]
    }
  };
  var ORDER = ["s27", "m26"];
  var DEFAULT = "s27";
  var KEY = "semester";

  function stored() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }
  function store(id) {
    try { localStorage.setItem(KEY, id); } catch (e) { /* private mode: URL still carries it */ }
  }

  var fromUrl = (/[?&]sem=([a-z0-9]+)/.exec(location.search) || [])[1];
  var id = SEMESTERS[fromUrl] ? fromUrl : SEMESTERS[stored()] ? stored() : DEFAULT;
  if (fromUrl === id) store(id);

  window.SEMESTER = {
    id: id,
    label: SEMESTERS[id].label,
    isDefault: id === DEFAULT,
    all: ORDER.map(function (k) { return { id: k, label: SEMESTERS[k].label }; }),
    choose: function (next) {
      if (!SEMESTERS[next] || next === id) return;
      store(next);
      location.href = location.pathname + (next === DEFAULT ? "" : "?sem=" + next) + location.hash;
    }
  };

  // Cache-busting: the pages load this file as js/semester.js?v=<version>;
  // the data files get the same ?v= so a deploy never mixes old and new files.
  var me = document.currentScript && document.currentScript.src;
  var ver = me && /[?&]v=([^&#]+)/.exec(me);
  var suffix = ver ? "?v=" + ver[1] : "";

  document.documentElement.setAttribute("data-sem", id);
  SEMESTERS[id].scripts.forEach(function (src) {
    document.write('<script src="' + src + suffix + '"><\/script>');
  });
})();
