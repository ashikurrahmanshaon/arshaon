/* arshaon.com: page behaviour. Everything is optional: the page reads and works without it. */
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  var M = window.__motion || { ptr: { x: 0, y: 0 }, reduce: false, onFrame: function () {} };
  var reduce = M.reduce;
  var fine = !!(window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches);
  var each = function (list, fn) { Array.prototype.forEach.call(list, fn); };
  var $$ = function (sel, el) { return (el || doc).querySelectorAll(sel); };

  /* ---------- things that only move while they are on screen ---------- */
  var REVEAL = '.panel, [data-rv], [data-in]';
  if ('IntersectionObserver' in window) {
    var amb = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { e.target.classList.toggle('is-in', e.isIntersecting); });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.05 });
    each($$('.amb'), function (el) { amb.observe(el); });

    // Blocks that arrive once. Whatever is already on screen stays exactly as it is;
    // only what is still below the fold is held back, and only once this script is running.
    var vh = window.innerHeight || 800;
    var once = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('is-in'); once.unobserve(e.target); }
      });
    }, { rootMargin: '0px 0px -7% 0px', threshold: 0.12 });
    each($$(REVEAL), function (el) {
      if (el.getBoundingClientRect().top < vh * 0.94) el.classList.add('is-in', 'was-in');
      else once.observe(el);
    });
    root.classList.add('rv-on');
  } else {
    each($$('.amb, ' + REVEAL), function (el) { el.classList.add('is-in'); });
  }

  /* ---------- panels: a light that follows the pointer along the borders ---------- */
  if (fine) {
    each($$('[data-spot]'), function (group) {
      var panels = group.classList.contains('panel') ? [group] : Array.prototype.slice.call($$('.panel', group));
      var pending = null;
      group.addEventListener('pointermove', function (ev) {
        var first = !pending;
        pending = ev;
        if (!first) return;
        requestAnimationFrame(function () {
          if (!pending) return;
          var x = pending.clientX, y = pending.clientY;
          pending = null;
          panels.forEach(function (p) {
            var r = p.getBoundingClientRect();
            p.style.setProperty('--mx', (x - r.left).toFixed(1) + 'px');
            p.style.setProperty('--my', (y - r.top).toFixed(1) + 'px');
            p.style.setProperty('--spot', '1');
          });
        });
      }, { passive: true });
      group.addEventListener('pointerleave', function () {
        pending = null;
        panels.forEach(function (p) { p.style.setProperty('--spot', '0'); });
      });
    });
  }

  /* ---------- cards lean a little toward the pointer ---------- */
  if (fine && !reduce) {
    each($$('[data-tilt3] > .panel:not(.scope)'), function (card) {
      card.addEventListener('pointermove', function (ev) {
        var r = card.getBoundingClientRect();
        card.style.setProperty('--tx', ((ev.clientX - r.left) / r.width - 0.5).toFixed(3));
        card.style.setProperty('--ty', ((ev.clientY - r.top) / r.height - 0.5).toFixed(3));
      }, { passive: true });
      card.addEventListener('pointerleave', function () {
        card.style.setProperty('--tx', '0');
        card.style.setProperty('--ty', '0');
      });
    });
  }

  /* ---------- outline buttons: a soft light under the pointer ---------- */
  if (fine) {
    doc.addEventListener('pointermove', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('.btn--line') : null;
      if (!b) return;
      var r = b.getBoundingClientRect();
      b.style.setProperty('--bx', (ev.clientX - r.left).toFixed(0) + 'px');
      b.style.setProperty('--by', (ev.clientY - r.top).toFixed(0) + 'px');
    }, { passive: true });
  }

  /* ---------- nav: settles once the page is scrolled, and a line that fills as it is read ---------- */
  var nav = doc.querySelector('.nav');
  var bar = doc.querySelector('.nav__bar');
  if (bar) {
    var lastP = -1, stuck = null;
    var hero = doc.querySelector('.hero');
    var onScroll = function () {
      var y = window.pageYOffset || 0;
      if (hero && !reduce) hero.style.setProperty('--sc', Math.min(1, y / Math.max(1, hero.offsetHeight)).toFixed(4));
      var max = root.scrollHeight - window.innerHeight;
      var p = max > 0 ? Math.min(1, Math.max(0, y / max)) : 0;
      if (Math.abs(p - lastP) > 0.001) { lastP = p; bar.style.setProperty('--scroll', p.toFixed(4)); }
      var s = y > 24;
      if (s !== stuck && nav) { stuck = s; nav.classList.toggle('is-stuck', s); }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    onScroll();
  }

  /* ---------- nav: a pill that sits behind the current section and follows the pointer ---------- */
  var links = $$('[data-nav]:not(section)');
  var linkBox = doc.querySelector('.nav__links');
  var ind = doc.querySelector('.nav__ind');
  var current = null, hovered = null;
  var place = function () {
    if (!ind || !linkBox) return;
    var target = hovered;
    if (!target) each($$('a[aria-current="true"]', linkBox), function (a) { target = a; });
    if (target && target.offsetWidth) {
      ind.style.width = target.offsetWidth + 'px';
      ind.style.transform = 'translateX(' + target.offsetLeft + 'px)';
      ind.style.opacity = '1';
    } else ind.style.opacity = '0';
  };
  var setCurrent = function (name) {
    if (name === current) return;
    current = name;
    each(links, function (a) {
      if (a.getAttribute('data-nav') === name) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
    place();
  };
  if (linkBox && fine) {
    each($$('a', linkBox), function (a) {
      a.addEventListener('pointerenter', function () { hovered = a; place(); });
    });
    linkBox.addEventListener('pointerleave', function () { hovered = null; place(); });
  }
  var sections = $$('section[data-nav]');
  if (sections.length && 'IntersectionObserver' in window) {
    var seen = {};
    var navIo = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { seen[e.target.id] = e.isIntersecting ? e.target.getAttribute('data-nav') : null; });
      var name = null;
      each(sections, function (s) { if (seen[s.id]) name = seen[s.id]; });
      setCurrent(name);
    }, { rootMargin: '-45% 0px -50% 0px' });
    each(sections, function (s) { navIo.observe(s); });
    window.addEventListener('resize', place, { passive: true });
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(place);
  }

  /* ---------- hero ticker: drifts on its own, and runs with the page when it is scrolled ---------- */
  var track = doc.querySelector('.ticker__track');
  if (track && !reduce && window.__motion) {
    var setW = 0, tx = 0, vel = 0, lastY = window.pageYOffset || 0, way = 1, held = false, flow = 1;
    var heroEl = doc.querySelector('.hero');
    var measureTrack = function () { var first = track.firstElementChild; setW = first ? first.offsetWidth : 0; };
    measureTrack();
    window.addEventListener('resize', measureTrack, { passive: true });
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(measureTrack);
    track.classList.add('is-driven');
    track.parentNode.addEventListener('pointerenter', function () { held = true; });
    track.parentNode.addEventListener('pointerleave', function () { held = false; });
    M.onFrame(function (t, dt) {
      var y = window.pageYOffset || 0;
      var v = (y - lastY) / Math.max(dt, 0.004);
      lastY = y;
      if (!setW || (heroEl && !heroEl.classList.contains('is-in'))) return;
      vel += (v - vel) * Math.min(1, dt * 6);
      if (Math.abs(vel) > 60) way = vel > 0 ? 1 : -1;
      flow += ((held ? 0 : 1) - flow) * Math.min(1, dt * 5);
      tx += (setW / 52 + Math.min(1400, Math.abs(vel)) * 0.3) * way * flow * dt;
      tx = ((tx % setW) + setW) % setW;
      track.style.transform = 'translate3d(' + (-tx).toFixed(2) + 'px,0,0)';
    });
  }

  /* ---------- process: each step lights up as it is reached ---------- */
  var stepsEl = doc.querySelector('.steps');
  if (stepsEl && 'IntersectionObserver' in window) {
    var litIo = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.classList.add('is-lit');
        stepsEl.classList.add('is-lit');
        litIo.unobserve(e.target);
      });
    }, { rootMargin: '0px 0px -22% 0px', threshold: 0.55 });
    each($$('.step', stepsEl), function (el) { litIo.observe(el); });
  } else if (stepsEl) {
    stepsEl.classList.add('is-lit');
    each($$('.step', stepsEl), function (el) { el.classList.add('is-lit'); });
  }

  /* ---------- a soft ring that trails the pointer and opens up over anything that can be used ---------- */
  if (fine && !reduce && window.__motion) {
    var cur = doc.createElement('div');
    cur.className = 'cursor';
    cur.setAttribute('aria-hidden', 'true');
    cur.appendChild(doc.createElement('i'));                 // the ring itself; the holder carries the position
    doc.body.appendChild(cur);
    var cx = -100, cy = -100, ctx = -100, cty = -100, shown = false, mode = '';
    doc.addEventListener('pointermove', function (ev) {
      if (ev.pointerType === 'touch') return;
      ctx = ev.clientX; cty = ev.clientY;
      if (!shown) { shown = true; cx = ctx; cy = cty; cur.classList.add('is-on'); }
      var el = ev.target && ev.target.closest ? ev.target.closest('input, textarea, select, a, button, label, .stage') : null;
      var m = !el ? '' : (el.classList.contains('stage') ? 'turn' : (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) ? 'text' : 'link'));
      if (m !== mode) { mode = m; cur.setAttribute('data-mode', m); }
    }, { passive: true });
    root.addEventListener('pointerleave', function () { shown = false; cur.classList.remove('is-on'); });
    doc.addEventListener('pointerdown', function () { cur.classList.add('is-down'); });
    doc.addEventListener('pointerup', function () { cur.classList.remove('is-down'); });
    M.onFrame(function (t, dt) {
      if (!shown) return;
      var k = 1 - Math.pow(0.0004, dt);
      cx += (ctx - cx) * k; cy += (cty - cy) * k;
      cur.style.transform = 'translate3d(' + cx.toFixed(1) + 'px,' + cy.toFixed(1) + 'px,0)';
    });
  }

  /* ---------- work: real screenshots, changing inside the device ---------- */
  each($$('[data-show]'), function (show) {
    var sets = Array.prototype.slice.call($$('[data-shots]', show));
    if (!sets.length) return;
    var n = sets[0].children.length;
    if (n < 2) return;
    var dots = doc.createElement('div');
    dots.className = 'shots__dots';
    dots.setAttribute('role', 'group');
    dots.setAttribute('aria-label', 'Screenshots');
    var btns = [];
    var idx = 0, timer = null, visible = false, hovering = false, chosen = false;
    var go = function (i) {
      idx = (i + n) % n;
      sets.forEach(function (set) {
        var k = idx % set.children.length;
        each(set.children, function (img, j) { img.classList.toggle('is-on', j === k); });
      });
      btns.forEach(function (b, j) { b.setAttribute('aria-pressed', j === idx ? 'true' : 'false'); });
    };
    var sync = function () {
      var want = visible && !hovering && !chosen && !reduce;   // once someone picks a screenshot, it stays
      if (want && !timer) timer = setInterval(function () { go(idx + 1); }, 4200);
      if (!want && timer) { clearInterval(timer); timer = null; }
    };
    for (var i = 0; i < n; i++) (function (i) {
      var b = doc.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', 'Show screenshot ' + (i + 1) + ' of ' + n);
      b.addEventListener('click', function () { chosen = true; go(i); sync(); });
      dots.appendChild(b);
      btns.push(b);
    })(i);
    show.appendChild(dots);
    go(0);
    show.addEventListener('pointerenter', function () { hovering = true; sync(); });
    show.addEventListener('pointerleave', function () { hovering = false; sync(); });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { visible = es[0].isIntersecting; sync(); }, { threshold: 0.4 }).observe(show);
    }
  });

  /* ---------- devices lean toward the pointer, the main buttons pull toward it ---------- */
  if (fine && !reduce) {
    each($$('[data-tilt]'), function (el) {
      var host = el.parentNode;
      host.addEventListener('pointermove', function (ev) {
        var r = host.getBoundingClientRect();
        var x = (ev.clientX - r.left) / r.width - 0.5, y = (ev.clientY - r.top) / r.height - 0.5;
        el.style.setProperty('--ry', (x * 9).toFixed(2) + 'deg');
        el.style.setProperty('--rx', (-y * 6).toFixed(2) + 'deg');
      }, { passive: true });
      host.addEventListener('pointerleave', function () {
        el.style.setProperty('--ry', '0deg');
        el.style.setProperty('--rx', '0deg');
      });
    });

    each($$('[data-magnet]'), function (el) {
      el.addEventListener('pointermove', function (ev) {
        var r = el.getBoundingClientRect();
        var x = (ev.clientX - r.left) / r.width - 0.5, y = (ev.clientY - r.top) / r.height - 0.5;
        el.style.transform = 'translate(' + (x * 10).toFixed(1) + 'px,' + (y * 8).toFixed(1) + 'px)';
      }, { passive: true });
      el.addEventListener('pointerleave', function () { el.style.transform = ''; });
    });
  }

  /* ---------- footer: the name lights up under the pointer ---------- */
  var mark = doc.querySelector('.foot__mark');
  if (mark && fine) {
    var foot = mark.parentNode;
    foot.addEventListener('pointermove', function (ev) {
      var r = mark.getBoundingClientRect();
      mark.style.setProperty('--fx', (ev.clientX - r.left).toFixed(0) + 'px');
      mark.style.setProperty('--fy', (ev.clientY - r.top).toFixed(0) + 'px');
      mark.style.setProperty('--fo', '1');
    }, { passive: true });
    foot.addEventListener('pointerleave', function () { mark.style.setProperty('--fo', '0'); });
  }

  /* ---------- the wire from the ad's button to the page's headline ---------- */
  var row = doc.querySelector('.flow__row');
  if (row) {
    var wsvg = row.querySelector('.flow__wire');
    var from = row.querySelector('.mock--ad .mock__btn');
    var adCard = row.querySelector('.mock--ad');
    var pageCard = row.querySelector('.mock--page');
    var to = row.querySelector('.mock--page .mock__say');
    var drawWire = function () {
      if (!wsvg || !from || !to) return;
      var R = row.getBoundingClientRect(), A = from.getBoundingClientRect(), B = to.getBoundingClientRect();
      if (!R.width) return;
      wsvg.setAttribute('viewBox', '0 0 ' + R.width.toFixed(1) + ' ' + R.height.toFixed(1));
      var x1, y1, x2, y2, d;
      if (B.top > A.bottom) {                         // stacked on a phone: run down the page
        x1 = A.left - R.left + A.width / 2; y1 = A.bottom - R.top + 8;
        x2 = B.left - R.left + 26; y2 = (pageCard ? pageCard.getBoundingClientRect().top : B.top) - R.top - 6;
        var my = (y1 + y2) / 2;
        d = 'M' + x1.toFixed(1) + ' ' + y1.toFixed(1) + ' C ' + x1.toFixed(1) + ' ' + my.toFixed(1) + ', ' + x2.toFixed(1) + ' ' + my.toFixed(1) + ', ' + x2.toFixed(1) + ' ' + y2.toFixed(1);
      } else {
        x1 = (adCard ? adCard.getBoundingClientRect().right : A.right) - R.left + 6; y1 = A.top - R.top + A.height / 2;
        x2 = B.left - R.left - 10; y2 = B.top - R.top + B.height / 2;
        var mx = (x1 + x2) / 2;
        d = 'M' + x1.toFixed(1) + ' ' + y1.toFixed(1) + ' C ' + mx.toFixed(1) + ' ' + y1.toFixed(1) + ', ' + mx.toFixed(1) + ' ' + y2.toFixed(1) + ', ' + x2.toFixed(1) + ' ' + y2.toFixed(1);
      }
      each($$('path', wsvg), function (p) { p.setAttribute('d', d); });
    };
    drawWire();
    window.addEventListener('resize', drawWire, { passive: true });
    window.addEventListener('load', drawWire);
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(drawWire);
    var flowPanel = row.parentNode;                   // the card moves a little as it arrives: measure again once it has landed
    if (flowPanel) flowPanel.addEventListener('transitionend', function (ev) { if (ev.target === flowPanel) drawWire(); });
  }

  /* ---------- copy buttons ---------- */
  var flash = function (btn) {
    var done = btn.getAttribute('data-done');
    if (!done) return;
    if (!btn.getAttribute('data-label')) btn.setAttribute('data-label', btn.textContent);
    btn.textContent = done;
    btn.classList.add('is-done');
    clearTimeout(btn._t);
    btn._t = setTimeout(function () {
      btn.textContent = btn.getAttribute('data-label');
      btn.classList.remove('is-done');
    }, 1800);
  };
  var selectNode = function (node) {
    try {
      if (node.select) { node.focus(); node.select(); return; }
      var range = doc.createRange();
      range.selectNodeContents(node);
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    } catch (e) { /* nothing more to try */ }
  };
  doc.addEventListener('click', function (ev) {
    var btn = ev.target.closest ? ev.target.closest('[data-copy],[data-copy-from]') : null;
    if (!btn) return;
    var src = btn.getAttribute('data-copy-from') ? doc.getElementById(btn.getAttribute('data-copy-from')) : null;
    var text = src ? src.value : btn.getAttribute('data-copy');
    var fallback = function () { selectNode(src || doc.getElementById('email-text') || btn); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { flash(btn); }, fallback);
    } else fallback();
  });

  /* ---------- contact form: opens a prefilled email draft, never claims to send ---------- */
  var form = doc.getElementById('contact-form');
  if (form) {
    var TO = 'contact@arshaon.com';
    var setErr = function (input, msg) {
      var id = input.id + '-err';
      var old = doc.getElementById(id);
      if (old) old.parentNode.removeChild(old);
      if (!msg) { input.removeAttribute('aria-invalid'); input.removeAttribute('aria-describedby'); return; }
      var p = doc.createElement('p');
      p.className = 'field__err';
      p.id = id;
      p.textContent = msg;
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', id);
      input.parentNode.appendChild(p);
    };
    var check = function (input) {
      var v = input.value.trim();
      var msg = '';
      if (input.name === 'name' && !v) msg = 'Add your name so I know who is writing.';
      if (input.name === 'email') {
        if (!v) msg = 'Add your email so I can reply.';
        else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) msg = 'That email doesn’t look complete. Check for a missing @ or ending.';
      }
      if (input.name === 'message' && v.length < 10) msg = 'Add a sentence or two about the project.';
      setErr(input, msg);
      return !msg;
    };
    each($$('input, textarea', form), function (input) {
      if (input.readOnly) return;
      input.addEventListener('blur', function () { if (input.getAttribute('aria-invalid')) check(input); });
      input.addEventListener('input', function () { if (input.getAttribute('aria-invalid')) check(input); });
    });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var f = form.elements;
      var bad = null;
      [f.name, f.email, f.message].forEach(function (input) { if (!check(input) && !bad) bad = input; });
      if (bad) { bad.focus(); return; }
      var need = f.need.value;
      var subject = 'Project enquiry: ' + need;
      var body = 'Hi Shaon,\n\n' + f.message.value.trim() + '\n\nWhat I need: ' + need + '\n\n' + f.name.value.trim() + '\n' + f.email.value.trim() + '\n';
      var draft = doc.getElementById('draft');
      var out = doc.getElementById('f-draft');
      if (out) out.value = 'To: ' + TO + '\nSubject: ' + subject + '\n\n' + body;
      if (draft) draft.hidden = false;
      try {
        window.location.href = 'mailto:' + TO + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
      } catch (e) { /* the copyable draft below is the fallback */ }
    });
  }
})();
