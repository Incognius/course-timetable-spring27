// Timetable export as an image (PNG) or a one-page PDF, from a dialog that
// previews the image. The grid is drawn on a canvas (always in light
// colours, so it prints well); the PDF wraps that drawing as a JPEG in a
// minimal hand-written PDF file, so no library is needed and it works
// offline / over file://.

(function () {
  "use strict";
  var A = window.APP, D = A.D;

  var SCALE = 2;          // canvas pixels per layout pixel
  var W = 1500;           // layout width
  var M = 36;             // outer margin
  var DAY_W = 64, LUNCH_W = 34, HEAD_H = 46;
  var FONT = '-apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  var INK = "#1d2433", DIM = "#5d6678", LINE = "#d5dae3", HEAD_BG = "#f3f5f9";
  var CLASH = "#c62828", CLASH_BG = "#fdecea";
  var PALETTE = [
    ["#2456d6", "#e8eefc"], ["#0f8b7d", "#dff3f0"], ["#7b4bd1", "#efe8fb"],
    ["#d9730d", "#fcefe2"], ["#c2417a", "#fbe7f0"], ["#3d8b37", "#e6f3e4"],
    ["#0a7ea4", "#e0f1f8"], ["#8a5a2b", "#f3ebe2"], ["#3b4cc0", "#e6e8f8"],
    ["#7a7a12", "#f1f1d9"], ["#a63d2f", "#f8e6e3"], ["#5b6b7f", "#e9edf2"]
  ];

  function font(size, weight) { return (weight || 400) + " " + size + "px " + FONT; }

  function sectionOf(sel) {
    var c = D.courses[sel.code];
    if (!c || !c.sections.length) return null;
    return c.sections.find(function (s) { return s.label === sel.sectionLabel; }) || c.sections[0];
  }

  // Lines of `text` that fit `maxW`, at most `maxLines` (the last one ends in
  // "…" if text was cut). Words longer than a line are broken by character.
  function wrap(ctx, text, maxW, maxLines) {
    var words = String(text).split(/\s+/).filter(Boolean), lines = [], cur = "";
    function push(l) { lines.push(l); }
    for (var i = 0; i < words.length; i++) {
      var w = words[i], tryLine = cur ? cur + " " + w : w;
      if (ctx.measureText(tryLine).width <= maxW) { cur = tryLine; continue; }
      if (cur) push(cur);
      cur = w;
      while (ctx.measureText(cur).width > maxW && cur.length > 1) {
        var k = cur.length - 1;
        while (k > 1 && ctx.measureText(cur.slice(0, k)).width > maxW) k--;
        push(cur.slice(0, k));
        cur = cur.slice(k);
      }
    }
    if (cur) push(cur);
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      var last = lines[maxLines - 1];
      while (last && ctx.measureText(last + "…").width > maxW) last = last.slice(0, -1);
      lines[maxLines - 1] = last.replace(/\s+$/, "") + "…";
    }
    return lines;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // Draws the timetable for `selection` ([{code, sectionLabel}]) and returns
  // the canvas. `info` = {title, subtitle}.
  function render(selection, info) {
    var sels = selection.filter(function (s) { return D.courses[s.code]; })
      .slice().sort(function (a, b) {
        return D.courses[a.code].name < D.courses[b.code].name ? -1 : 1;
      });
    var color = {};
    sels.forEach(function (s, i) { color[s.code] = PALETTE[i % PALETTE.length]; });

    // cells and clashes, as on the page
    var cells = {}, clash = {};
    sels.forEach(function (sel) {
      var sec = sectionOf(sel);
      if (!sec) return;
      sec.meetings.forEach(function (m) {
        (cells[m.day + m.period] = cells[m.day + m.period] || []).push(sel);
      });
    });
    Object.keys(cells).forEach(function (k) {
      var l = cells[k];
      for (var i = 0; i < l.length; i++)
        for (var j = i + 1; j < l.length; j++)
          if (A.halvesOverlap(D.courses[l[i].code].half, D.courses[l[j].code].half)) clash[k] = true;
    });

    var measure = document.createElement("canvas").getContext("2d");
    var periods = D.periods;
    var gridW = W - 2 * M;
    var colW = (gridW - DAY_W - LUNCH_W) / periods.length;
    var lunchAfter = 3; // lunch break sits between periods 3 and 4
    function colX(n) { // left edge of period n's column, relative to grid
      return DAY_W + (n - 1) * colW + (n > lunchAfter ? LUNCH_W : 0);
    }

    // lay out each event block: name (up to 3 lines) + detail line
    var PAD = 6, EV_PAD = 7, NAME_LH = 17, SUB_LH = 15, EV_GAP = 5;
    function evLayout(sel) {
      var c = D.courses[sel.code];
      measure.font = font(13.5, 600);
      var lines = wrap(measure, c.name, colW - 2 * PAD - EV_PAD - 8, 3);
      var sub = [c.code];
      if (sel.sectionLabel) sub.push("Sec " + sel.sectionLabel);
      if (c.half) sub.push(c.half);
      return { sel: sel, lines: lines, sub: sub.join(" · "),
               h: EV_PAD * 2 - 2 + lines.length * NAME_LH + SUB_LH };
    }
    var rows = A.DAY_ORDER.map(function (day) {
      var h = 0, lay = {};
      periods.forEach(function (p) {
        var evs = (cells[day + p.n] || []).map(evLayout);
        lay[p.n] = evs;
        var ch = evs.reduce(function (s, e) { return s + e.h; }, 0) + Math.max(0, evs.length - 1) * EV_GAP;
        h = Math.max(h, ch);
      });
      return { day: day, lay: lay, h: Math.max(h + 2 * PAD, 70) };
    });
    var gridH = HEAD_H + rows.reduce(function (s, r) { return s + r.h; }, 0);

    // course list under the grid, two columns
    var LIST_LH = 22, listCols = 2, listColW = (gridW - 24) / listCols;
    var listRows = Math.ceil(sels.length / listCols);
    var credits = sels.reduce(function (s, sel) { return s + (D.courses[sel.code].credits || 0); }, 0);

    var TITLE_H = 74;
    var listTop = M + TITLE_H + gridH + 30;
    var H = listTop + 30 + listRows * LIST_LH + 40;

    var canvas = document.createElement("canvas");
    canvas.width = W * SCALE;
    canvas.height = Math.ceil(H * SCALE);
    var ctx = canvas.getContext("2d");
    ctx.scale(SCALE, SCALE);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = "alphabetic";

    // title block
    ctx.fillStyle = INK;
    ctx.font = font(26, 700);
    ctx.fillText(info.title, M, M + 26);
    ctx.fillStyle = DIM;
    ctx.font = font(14);
    ctx.fillText(info.subtitle, M, M + 52);
    ctx.textAlign = "right";
    ctx.fillText(credits + " credits · " + sels.length + " course" + (sels.length === 1 ? "" : "s"),
      W - M, M + 26);
    ctx.textAlign = "left";

    // grid frame
    var gx = M, gy = M + TITLE_H;
    ctx.fillStyle = HEAD_BG;
    ctx.fillRect(gx, gy, gridW, HEAD_H);
    ctx.fillRect(gx, gy, DAY_W, gridH);
    ctx.fillStyle = "#f7f4ec";
    ctx.fillRect(gx + colX(lunchAfter + 1) - LUNCH_W, gy, LUNCH_W, gridH);

    // header labels
    ctx.textAlign = "center";
    periods.forEach(function (p) {
      var x = gx + colX(p.n) + colW / 2;
      ctx.fillStyle = INK;
      ctx.font = font(14, 600);
      ctx.fillText(p.start + " – " + p.end, x, gy + 20);
      ctx.fillStyle = DIM;
      ctx.font = font(11.5);
      ctx.fillText("Period " + p.n, x, gy + 37);
    });
    // lunch label, rotated
    ctx.save();
    ctx.translate(gx + colX(lunchAfter + 1) - LUNCH_W / 2, gy + gridH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = "#9a8f73";
    ctx.font = font(12, 600);
    ctx.fillText("L U N C H   13:05 – 14:00", 0, 4);
    ctx.restore();

    // rows
    var y = gy + HEAD_H;
    rows.forEach(function (r) {
      ctx.fillStyle = INK;
      ctx.font = font(15, 700);
      ctx.textAlign = "center";
      ctx.fillText(r.day, gx + DAY_W / 2, y + r.h / 2 + 5);
      ctx.textAlign = "left";
      periods.forEach(function (p) {
        var cx = gx + colX(p.n);
        if (clash[r.day + p.n]) {
          ctx.fillStyle = CLASH_BG;
          ctx.fillRect(cx, y, colW, r.h);
        }
        var ey = y + PAD;
        r.lay[p.n].forEach(function (ev) {
          var col = color[ev.sel.code];
          var ex = cx + PAD, ew = colW - 2 * PAD;
          ctx.fillStyle = col[1];
          roundRect(ctx, ex, ey, ew, ev.h, 5);
          ctx.fill();
          ctx.fillStyle = col[0];
          roundRect(ctx, ex, ey, 4, ev.h, 2);
          ctx.fill();
          ctx.fillStyle = INK;
          ctx.font = font(13.5, 600);
          ev.lines.forEach(function (ln, i) {
            ctx.fillText(ln, ex + EV_PAD + 4, ey + EV_PAD + 11 + i * NAME_LH);
          });
          ctx.fillStyle = DIM;
          ctx.font = font(11.5);
          ctx.fillText(ev.sub, ex + EV_PAD + 4, ey + EV_PAD + 11 + ev.lines.length * NAME_LH);
          ey += ev.h + EV_GAP;
        });
        if (clash[r.day + p.n]) {
          ctx.strokeStyle = CLASH;
          ctx.lineWidth = 2;
          ctx.strokeRect(cx + 1, y + 1, colW - 2, r.h - 2);
          ctx.fillStyle = CLASH;
          ctx.font = font(10.5, 700);
          ctx.textAlign = "right";
          ctx.fillText("CLASH", cx + colW - 6, y + r.h - 6);
          ctx.textAlign = "left";
        }
      });
      y += r.h;
      ctx.strokeStyle = LINE;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(gx, y + 0.5);
      ctx.lineTo(gx + gridW, y + 0.5);
      ctx.stroke();
    });

    // grid lines
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(gx, gy + HEAD_H + 0.5);
    ctx.lineTo(gx + gridW, gy + HEAD_H + 0.5);
    [DAY_W].concat(periods.map(function (p) { return colX(p.n); })).forEach(function (x) {
      ctx.moveTo(gx + x + 0.5, gy);
      ctx.lineTo(gx + x + 0.5, gy + gridH);
    });
    ctx.moveTo(gx + colX(lunchAfter + 1) - LUNCH_W + 0.5, gy);
    ctx.lineTo(gx + colX(lunchAfter + 1) - LUNCH_W + 0.5, gy + gridH);
    ctx.stroke();
    ctx.strokeStyle = "#b9c0cc";
    roundRect(ctx, gx + 0.5, gy + 0.5, gridW - 1, gridH - 1, 6);
    ctx.stroke();

    // course list
    ctx.fillStyle = INK;
    ctx.font = font(15, 700);
    ctx.fillText("Courses", M, listTop + 6);
    sels.forEach(function (sel, i) {
      var c = D.courses[sel.code], sec = sectionOf(sel);
      var lx = M + Math.floor(i / listRows) * (listColW + 24);
      var ly = listTop + 30 + (i % listRows) * LIST_LH;
      ctx.fillStyle = color[sel.code][0];
      roundRect(ctx, lx, ly - 11, 11, 11, 2);
      ctx.fill();
      ctx.fillStyle = DIM;
      ctx.font = font(12.5, 600);
      ctx.fillText(c.code, lx + 18, ly);
      var right = (c.credits != null ? c.credits + " cr" : c.ltpc) + " · " +
        (sec ? (sel.sectionLabel ? "Sec " + sel.sectionLabel + " " : "") + A.meetingsText(sec.meetings)
             : "No grid slot");
      ctx.font = font(12.5);
      var rw = ctx.measureText(right).width;
      ctx.fillText(right, lx + listColW - rw, ly);
      ctx.fillStyle = INK;
      ctx.font = font(13.5);
      var nameW = listColW - 18 - 78 - rw - 12;
      ctx.fillText(wrap(ctx, c.name, nameW, 1)[0] || "", lx + 18 + 78, ly);
    });

    ctx.fillStyle = "#8a93a3";
    ctx.font = font(11.5);
    ctx.fillText(info.footer || "", M, H - 18);
    return canvas;
  }

  // One-page PDF holding the drawing as a JPEG (PDFs embed JPEG data as is,
  // via /DCTDecode). A4, landscape or portrait to suit the drawing's shape.
  function pdfBytes(jpeg, imgW, imgH) {
    var landscape = imgW >= imgH;
    var pw = landscape ? 842 : 595, ph = landscape ? 595 : 842, margin = 24;
    var s = Math.min((pw - 2 * margin) / imgW, (ph - 2 * margin) / imgH);
    var dw = imgW * s, dh = imgH * s;
    var x = (pw - dw) / 2, y = ph - margin - dh;
    var content = "q " + dw.toFixed(2) + " 0 0 " + dh.toFixed(2) + " " +
      x.toFixed(2) + " " + y.toFixed(2) + " cm /Im0 Do Q";

    var enc = new TextEncoder(), parts = [], offsets = [], length = 0;
    function add(x) {
      var b = typeof x === "string" ? enc.encode(x) : x;
      parts.push(b);
      length += b.length;
    }
    function obj(n, body) { offsets[n] = length; add(n + " 0 obj\n" + body + "\nendobj\n"); }

    add("%PDF-1.4\n");
    obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
    obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
    obj(3, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + pw + " " + ph + "] " +
      "/Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>");
    offsets[4] = length;
    add("4 0 obj\n<< /Type /XObject /Subtype /Image /Width " + imgW + " /Height " + imgH +
      " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " +
      jpeg.length + " >>\nstream\n");
    add(jpeg);
    add("\nendstream\nendobj\n");
    obj(5, "<< /Length " + content.length + " >>\nstream\n" + content + "\nendstream");
    obj(6, "<< /Title (Timetable) /Producer (course timetable site) >>");

    var xref = length, n = 7, table = "xref\n0 " + n + "\n0000000000 65535 f \n";
    for (var i = 1; i < n; i++) table += ("0000000000" + offsets[i]).slice(-10) + " 00000 n \n";
    add(table + "trailer\n<< /Size " + n + " /Root 1 0 R /Info 6 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
    return new Blob(parts, { type: "application/pdf" });
  }

  function canvasBytes(canvas, type, quality) {
    // synchronous (toDataURL), so everything happens inside the click
    var b64 = canvas.toDataURL(type, quality).split(",")[1];
    var bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  // Export dialog: a preview of the image plus real links to the PNG and the
  // PDF. Tapping a plain <a download> link is what works most widely (iPhone
  // Safari, Android); in-app browsers (WhatsApp, Instagram) often block
  // downloads, so the dialog also offers Share and press-and-hold on the image.
  var urls = [];
  function dialog() {
    var el = document.getElementById("export-overlay");
    if (el) return el;
    el = document.createElement("div");
    el.id = "export-overlay";
    el.className = "modal-overlay export-overlay";
    el.innerHTML =
      '<div class="modal export-modal" role="dialog" aria-modal="true" aria-labelledby="export-title">' +
      '<button class="close" type="button" aria-label="Close">×</button>' +
      '<h2 id="export-title">Export timetable</h2>' +
      '<div class="export-actions">' +
      '<a class="btn primary" id="export-png">Download image (PNG)</a>' +
      '<a class="btn" id="export-pdf">Download PDF</a>' +
      '<button class="btn" type="button" id="export-share" hidden>Share…</button>' +
      "</div>" +
      '<p class="export-hint">On a phone you can also press and hold the image to save it. ' +
      "If nothing downloads inside WhatsApp or Instagram, open the site in Safari or Chrome.</p>" +
      '<img id="export-img" alt="Timetable preview">' +
      "</div>";
    document.body.appendChild(el);
    function close() {
      el.classList.remove("open");
      urls.forEach(function (u) { URL.revokeObjectURL(u); });
      urls = [];
    }
    el.addEventListener("click", function (e) {
      if (e.target === el || e.target.closest(".close")) close();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && el.classList.contains("open")) close();
    });
    return el;
  }

  function open(selection, info, baseName) {
    var canvas = render(selection, info);
    var pngBytes = canvasBytes(canvas, "image/png");
    var png = new Blob([pngBytes], { type: "image/png" });
    var pdf = pdfBytes(canvasBytes(canvas, "image/jpeg", 0.92), canvas.width, canvas.height);
    var el = dialog();
    var pngUrl = URL.createObjectURL(png), pdfUrl = URL.createObjectURL(pdf);
    urls.push(pngUrl, pdfUrl);
    var a = el.querySelector("#export-png"), b = el.querySelector("#export-pdf");
    a.href = pngUrl; a.download = baseName + ".png";
    b.href = pdfUrl; b.download = baseName + ".pdf";
    el.querySelector("#export-img").src = pngUrl;

    var share = el.querySelector("#export-share");
    var file = typeof File === "function" ? new File([png], baseName + ".png", { type: "image/png" }) : null;
    var canShare = !!(file && navigator.canShare && navigator.canShare({ files: [file] }));
    share.hidden = !canShare;
    share.onclick = canShare ? function () {
      navigator.share({ files: [file], title: info.title }).catch(function () { /* cancelled */ });
    } : null;
    el.classList.add("open");
    a.focus();
  }

  window.TT_EXPORT = { render: render, open: open, pdfBytes: pdfBytes };
})();
