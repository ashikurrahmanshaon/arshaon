/* The page works without this file. It adds three things: the board leaning toward the
   mouse, the light on each card following it, and the Copy button. */
(function () {
  "use strict";

  var root = document.documentElement;
  var mm = window.matchMedia ? function (q) { return window.matchMedia(q); } : function () { return { matches: false }; };
  var still = mm("(prefers-reduced-motion: reduce)");
  var fine = mm("(hover: hover) and (pointer: fine)");
  var wide = mm("(min-width: 1240px)");

  /* ---- the board leans toward the mouse, then comes to rest ----
     It leans while the mouse moves and levels out a moment after it stops, so that
     text being read is always flat and sharp. */
  var board = document.getElementById("board");
  var tilt = { x: 0, y: 0, ax: 0, ay: 0, raf: 0, moved: 0, then: 0 };
  var MAX = 3.6;                                           // degrees
  var REST = 900;                                          // ms without movement before it levels out

  function lean(now) {
    tilt.raf = 0;
    var dt = tilt.then ? now - tilt.then : 16;
    tilt.then = now;
    var resting = now - tilt.moved > REST;
    var ax = resting ? 0 : tilt.ax, ay = resting ? 0 : tilt.ay;
    var k = 1 - Math.exp(-dt / (resting ? 320 : 170));     // the same pace on a slow screen and a fast one
    tilt.x += (ax - tilt.x) * k;
    tilt.y += (ay - tilt.y) * k;
    if (resting && Math.abs(tilt.x) < 0.02 && Math.abs(tilt.y) < 0.02) {   // level again: drop the 3D transform altogether
      tilt.x = 0; tilt.y = 0; tilt.then = 0;
      board.classList.remove("is-leaning");
      return;
    }
    board.style.setProperty("--rx", tilt.x.toFixed(3) + "deg");
    board.style.setProperty("--ry", tilt.y.toFixed(3) + "deg");
    board.style.setProperty("--lift", Math.min(1, Math.sqrt(tilt.x * tilt.x + tilt.y * tilt.y) / MAX).toFixed(3));
    board.classList.add("is-leaning");
    tilt.raf = requestAnimationFrame(lean);
  }
  function aim(x, y) {
    tilt.ax = x; tilt.ay = y;
    tilt.moved = x || y ? performance.now() : 0;
    if (!tilt.raf) tilt.raf = requestAnimationFrame(lean);
  }
  function leaning() { return board && fine.matches && wide.matches && !still.matches; }

  if (board && window.requestAnimationFrame && window.performance) {
    window.addEventListener("pointermove", function (ev) {
      if (!leaning() || (ev.pointerType && ev.pointerType !== "mouse" && ev.pointerType !== "pen")) return;
      var nx = ev.clientX / window.innerWidth - 0.5, ny = ev.clientY / window.innerHeight - 0.5;
      aim(-ny * 2 * MAX * 0.75, nx * 2 * MAX);
    }, { passive: true });
    document.addEventListener("mouseleave", function () { aim(0, 0); });
    window.addEventListener("blur", function () { aim(0, 0); });
    var level = function () { if (!leaning()) aim(0, 0); };
    [still, fine, wide].forEach(function (q) { if (q.addEventListener) q.addEventListener("change", level); });
  }

  /* ---- the light on a card follows the mouse ---- */
  Array.prototype.forEach.call(document.querySelectorAll(".pane"), function (pane) {
    pane.addEventListener("pointermove", function (ev) {
      if (ev.pointerType && ev.pointerType !== "mouse" && ev.pointerType !== "pen") return;
      var r = pane.getBoundingClientRect();
      pane.style.setProperty("--mx", (ev.clientX - r.left - 7).toFixed(0) + "px");
      pane.style.setProperty("--my", (ev.clientY - r.top - 7).toFixed(0) + "px");
    }, { passive: true });
    pane.addEventListener("pointerleave", function () {
      pane.style.removeProperty("--mx");
      pane.style.removeProperty("--my");
    });
  });

  /* ---- Copy ---- */
  var live = document.getElementById("live");
  Array.prototype.forEach.call(document.querySelectorAll("[data-copy]"), function (btn) {
    var label = btn.textContent, timer = 0;
    function say(text, ok) {
      btn.textContent = text;
      btn.classList.toggle("is-done", !!ok);
      if (live) live.textContent = ok ? "Email address copied." : "";
      clearTimeout(timer);
      timer = setTimeout(function () { btn.textContent = label; btn.classList.remove("is-done"); }, 1800);
    }
    function pick() {                                      // no clipboard access: select the address so Ctrl+C works
      var el = btn.previousElementSibling;
      if (!el || !window.getSelection) return;
      var range = document.createRange();
      range.selectNodeContents(el);
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      say("Selected", false);
    }
    btn.addEventListener("click", function () {
      var text = btn.getAttribute("data-copy");
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { say("Copied", true); }, pick);
      } else {
        pick();
      }
    });
  });

  /* ---- work on a phone: swipe sideways, or use the dots ---- */
  var row = document.getElementById("works"), dots = document.getElementById("dots");
  if (row && dots) {
    var pieces = Array.prototype.slice.call(row.children);
    var marks = Array.prototype.slice.call(dots.querySelectorAll("button"));
    var show = function (i) {
      var el = pieces[Math.max(0, Math.min(pieces.length - 1, i))];
      var pad = parseFloat(getComputedStyle(row).scrollPaddingLeft) || 0;
      row.scrollTo({ left: el.offsetLeft - pad, behavior: still.matches ? "auto" : "smooth" });
    };
    var mark = function (i) {
      marks.forEach(function (b, n) { if (n === i) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); });
    };
    dots.hidden = false;
    marks.forEach(function (b, i) { b.addEventListener("click", function () { show(i); }); });
    if ("IntersectionObserver" in window) {
      var part = pieces.map(function () { return 0; });
      var watch = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { part[pieces.indexOf(en.target)] = en.intersectionRatio; });
        mark(part.indexOf(Math.max.apply(null, part)));
      }, { root: row, threshold: [0.2, 0.4, 0.6, 0.8, 1] });
      pieces.forEach(function (el) { watch.observe(el); });
    }
  }

  /* ---- the bar on a phone shows which card is on screen ---- */
  var links = Array.prototype.slice.call(document.querySelectorAll(".dock a[href^='#']"));
  if (links.length && "IntersectionObserver" in window) {
    var seen = {};
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { seen[en.target.id] = en.isIntersecting ? en.intersectionRatio : 0; });
      var best = null, top = 0;
      Object.keys(seen).forEach(function (id) { if (seen[id] > top) { top = seen[id]; best = id; } });
      if (!best) return;
      links.forEach(function (a) {
        if (a.getAttribute("href") === "#" + best) a.setAttribute("aria-current", "true");
        else a.removeAttribute("aria-current");
      });
    }, { rootMargin: "-35% 0px -45% 0px", threshold: [0, 0.01, 0.25, 0.5, 0.75, 1] });
    links.forEach(function (a) {
      var el = document.getElementById(a.getAttribute("href").slice(1));
      if (el) io.observe(el);
    });
  }
})();
