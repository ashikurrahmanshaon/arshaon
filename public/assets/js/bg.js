/* The metal behind the glass, and the frost inside it.

   The metal is a slow height field of folded sine waves, shaded as polished metal in a dark
   studio: one low light it reflects sharply on one side and softly on the other, a second
   warm one from below, and a thin oil-film tint where the surface turns away. No textures
   and no noise tables, so it is the same picture on every graphics card.

   It looks after the machine it runs on. The picture is drawn at a modest size and stretched,
   and at half speed while nothing is happening. If frames still arrive late, it works down
   this list, one step at a time:

   1. The frost. Each slab normally blurs what is behind it the browser's own way, which is
      heavy over three large slabs on a high-resolution screen. The script takes that over:
      it draws the same metal very small (one pixel for every 28 on the page) into a canvas
      in each slab, and stretching that blurs it. The same look for a fraction of the work.
      The choice is remembered for this screen, so the next visit starts smooth.
   2. A smaller picture, in three steps. If a smaller picture brings frames no sooner, the
      picture was not what held them up (a screen or a power-saving mode that runs at half
      speed, say): it is put back and left alone.
   3. A still picture.

   Without this script, or without WebGL, the style sheet shows a still backdrop and the
   browser's own blur. To see either kind of glass on one machine, add ?glass=frost or
   ?glass=blur to the address. */
(function () {
  "use strict";

  var canvas = document.getElementById("bg");
  if (!canvas || !window.requestAnimationFrame) return;

  var root = document.documentElement;
  var still = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  var T0 = 30;                                             // where in the flow the page opens
  var STEPS = [1, 0.75, 0.56, 0.42];                       // picture size, from full to smallest
  var GRAIN = 1.75;                                        // one frost pixel covers this many rem of the page (28px at the usual size): the blur
  var OVER = 200;                                          // the frost picture reaches this far above and below the window
  var KEY = "arshaon-glass";                               // where the choice of frost is remembered
  var test = window.__bg || {};                            // set only by the test scripts in tools/:
  var fixed = test.fixed === true;                         //   fixed: judge nothing: never frost by itself, never shrink, never stop
                                                           //   time:  hold the flow at this many seconds
                                                           //   frost: true or false, the frost on or off from the start
                                                           //   grain: another value for GRAIN
  if (typeof test.grain === "number") GRAIN = test.grain;
  /* To check one machine by hand: add ?glass=frost or ?glass=blur to the address. */
  var asked = /[?&]glass=(frost|blur)(?:&|$)/.exec(window.location.search || "");
  var want = typeof test.frost === "boolean" ? (test.frost ? "frost" : "blur") : (asked ? asked[1] : "");

  var VERT = "attribute vec2 a;void main(){gl_Position=vec4(a,0.0,1.0);}";
  var FRAG = [
    "#ifdef GL_OES_standard_derivatives",
    "#extension GL_OES_standard_derivatives : enable",
    "#endif",
    "#ifdef GL_FRAGMENT_PRECISION_HIGH",
    "precision highp float;",
    "#else",
    "precision mediump float;",
    "#endif",
    "uniform vec2 uRes; uniform vec2 uSpan; uniform float uTime; uniform vec2 uMouse; uniform float uPush; uniform float uShift; uniform float uSat; uniform float uProbe;",
    "float height(vec2 p){",
    "  float t=uTime*0.11; vec2 q=p;",
    "  q+=0.60*vec2(sin(q.y*0.85+t*1.3),sin(q.x*0.75-t*1.1));",
    "  q+=0.26*vec2(sin(q.y*2.0-t*0.9+1.7),sin(q.x*1.8+t*1.2+0.6));",
    "  float h=0.50*sin(q.x*1.05+q.y*0.55+t*0.8);",
    "  h+=0.30*sin(-q.x*0.70+q.y*1.55-t*0.6+1.3);",
    "  h+=0.18*sin(q.x*2.20-q.y*1.05+t*1.1+2.1);",
    "  h+=0.08*sin(q.x*3.30+q.y*2.90-t*0.9+0.4);",
    "  float d=length(p-uMouse); h+=uPush*exp(-d*d*2.6);",                 // the surface rises under the mouse
    "  return h*0.5;",
    "}",
    "float edge(float a){",                                                  // a sharp edge, one pixel soft
    "#ifdef GL_OES_standard_derivatives",
    "  float w=max(fwidth(a)*1.4,0.004);",
    "#else",
    "  float w=0.02;",
    "#endif",
    "  return smoothstep(0.0,w,a);",
    "}",
    "void main(){",
    "  vec2 uv=(gl_FragCoord.xy/uRes-0.5)*uSpan; vec2 p=uv*1.7+vec2(0.0,uShift); float e=0.006;",
    "  float h=height(p), hx=height(p+vec2(e,0.0)), hy=height(p+vec2(0.0,e));",
    "  vec3 n=normalize(vec3(-(hx-h)/e*4.2,-(hy-h)/e*4.2,1.0));",
    "  vec3 r=reflect(vec3(0.0,0.0,-1.0),n);",
    "  vec3 cool=vec3(0.80,0.88,1.00), viol=vec3(0.74,0.70,1.00), warm=vec3(1.00,0.82,0.66), rose=vec3(1.00,0.68,0.80);",
    "  float a1=r.y-0.30, a2=-r.y-0.45;",
    "  vec3 col=vec3(0.006,0.007,0.010);",
    "  col+=mix(cool,viol,smoothstep(-0.6,0.6,r.x))*edge(a1)*exp(-max(a1,0.0)*5.5)*1.25;",    // the key light
    "  col+=mix(warm,rose,0.6)*edge(a2)*exp(-max(a2,0.0)*7.0)*0.80;",                        // the warm light from below
    "  float f=1.0-n.z;",
    "  vec3 film=0.5+0.5*cos(6.2831*(f*1.8+h*0.9+vec3(0.00,0.33,0.67)));",                   // oil-film colours
    "  col=mix(col,col*film*1.9,0.40*smoothstep(0.02,0.5,f));",
    "  col+=vec3(0.10,0.11,0.16)*pow(f,1.5)*0.35;",
    "  col*=1.0-0.62*dot(uv,uv);",
    "  col=col/(1.0+col*0.6); col=pow(col,vec3(0.92));",
    "  col=mix(vec3(dot(col,vec3(0.2126,0.7152,0.0722))),col,uSat);",                        // glass deepens the colours a little
    "  gl_FragColor=uProbe>0.5?vec4(1.0,0.0,1.0,1.0):vec4(col,1.0);",                        // or one known colour, for the check in makeFrost
    "}"
  ].join("\n");
  var NAMES = ["uRes", "uSpan", "uTime", "uMouse", "uPush", "uShift", "uSat", "uProbe"];

  var sharp = null, frost = null, noFrost = false, raf = 0, shown = false, frozen = -1;   // frozen: the moment it stopped, or -1
  var mouse = [0.3, 0.1], aim = [0.3, 0.1], push = 0, pushAim = 0, stirred = -1e9;
  var boxW = 0, boxH = 0, boxD = 0, lastDraw = 0, lastTick = 0, step = 0, slow = 0, counted = 0, judgeFrom = 2000;
  var skip = 0, before = 0, settled = false;               // judging: ticks to pass over after a change, the pace before the last shrink, done shrinking

  function clock() { return window.performance && performance.now ? performance.now() : 0; }

  /* One WebGL surface with the metal's program on it: { gl, U } or null. */
  function make(cv) {
    var opts = { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "low-power" };
    var gl = null;
    try { gl = cv.getContext("webgl", opts) || cv.getContext("experimental-webgl", opts); } catch (err) { gl = null; }
    if (!gl) return null;
    gl.getExtension("OES_standard_derivatives");
    var prog = gl.createProgram(), ok = true;
    [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]].forEach(function (pair) {
      var s = gl.createShader(pair[0]);
      gl.shaderSource(s, pair[1]);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) ok = false;
      gl.attachShader(prog, s);
    });
    if (!ok) return null;
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, "a");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    var U = {};
    NAMES.forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
    return { gl: gl, U: U };
  }

  /* The frost: a second, tiny surface off the page, a plain copy of it to read from, and a small
     canvas in each slab. Returns null where it cannot work; the slabs then keep the browser's blur. */
  function makeFrost() {
    var slabs = document.querySelectorAll(".pane");
    if (!slabs.length) return null;
    var cv = document.createElement("canvas");
    cv.width = cv.height = 4;
    var made = make(cv);
    var copy = document.createElement("canvas"), cctx = copy.getContext && copy.getContext("2d");
    if (!made || !cctx) return null;

    /* Does a picture drawn on the graphics card arrive in a plain canvas on this machine?
       Draw one known colour, carry it across the same way the frost will be, and look. */
    var seen = null;
    try {
      var look = document.createElement("canvas");
      look.width = look.height = 4;
      var lctx = look.getContext("2d");
      made.gl.viewport(0, 0, 4, 4);
      made.gl.uniform2f(made.U.uRes, 4, 4);
      made.gl.uniform2f(made.U.uSpan, 1, 1);
      made.gl.uniform1f(made.U.uSat, 1);
      made.gl.uniform1f(made.U.uProbe, 1);
      made.gl.drawArrays(made.gl.TRIANGLES, 0, 3);
      lctx.drawImage(cv, 0, 0);
      seen = lctx.getImageData(1, 1, 1, 1).data;
    } catch (err) { seen = null; }
    made.gl.uniform1f(made.U.uProbe, 0);
    if (!seen || seen[0] < 200 || seen[1] > 60 || seen[2] < 200 || seen[3] < 250) return null;

    var list = [];
    Array.prototype.forEach.call(slabs, function (el) {
      var holder = el.querySelector(":scope > .frost") || document.createElement("div");
      var c = holder.querySelector("canvas") || document.createElement("canvas");
      var ctx = c.getContext("2d");
      if (!ctx) return;
      holder.className = "frost";
      holder.setAttribute("aria-hidden", "true");
      if (!c.parentNode) holder.appendChild(c);
      if (!holder.parentNode) el.insertBefore(holder, el.firstChild);
      list.push({ el: el, c: c, ctx: ctx });
    });
    if (list.length !== slabs.length) return null;
    cv.addEventListener("webglcontextlost", function (ev) {  // back to the browser's blur; the frost is made again if it is needed
      ev.preventDefault();
      if (frost && frost.cv === cv) { frost = null; root.classList.remove("frost-on"); }
    });
    return { cv: cv, gl: made.gl, U: made.U, copy: copy, cctx: cctx, list: list, grain: 28, kx: 28, ky: 28, on: false };
  }

  /* Turn the frost on. True if it is on afterwards. */
  function useFrost() {
    if (!frost && !noFrost) {
      frost = makeFrost();
      if (!frost) noFrost = true;
    }
    return !!frost;
  }

  /* This screen, as a short string: the choice of frost is remembered for it, and looked at afresh on another. */
  function screenMark() {
    var s = window.screen || {};
    return [Math.round((window.devicePixelRatio || 1) * 100), s.width || 0, s.height || 0].join("x");
  }
  function recall() { try { return window.localStorage.getItem(KEY) === screenMark(); } catch (err) { return false; } }
  function remember() { try { window.localStorage.setItem(KEY, screenMark()); } catch (err) { /* private window: decide again next time */ } }

  /* The drawing surfaces. The sharp one: at most about 1.1 million pixels, fewer on a slow graphics card. */
  function size(force) {
    var w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight, d = window.devicePixelRatio || 1;
    if (!force && w === boxW && d === boxD && Math.abs(h - boxH) < 120) return;   // a phone's address bar sliding away is not a resize
    boxW = w; boxH = h; boxD = d;
    var scale = Math.min(Math.min(d, 1.5), Math.sqrt(1.1e6 / (w * h))) * STEPS[step];
    canvas.width = Math.max(2, Math.round(w * scale));
    canvas.height = Math.max(2, Math.round(h * scale));
    sharp.gl.viewport(0, 0, canvas.width, canvas.height);
    if (frost) {
      var g = frost.grain = Math.max(12, (parseFloat(window.getComputedStyle(root).fontSize) || 16) * GRAIN);   // follows the page's own scale, as the style sheet's blur does
      var fw = Math.max(4, Math.round(w / g)), fh = Math.max(4, Math.round((h + 2 * OVER) / g));
      frost.cv.width = frost.copy.width = fw;
      frost.cv.height = frost.copy.height = fh;
      frost.gl.viewport(0, 0, fw, fh);
      frost.kx = w / fw;
      frost.ky = (h + 2 * OVER) / fh;
    }
  }

  function paint(s, cv, spanY, sat, time) {
    var gl = s.gl, U = s.U;
    gl.uniform2f(U.uRes, cv.width, cv.height);
    gl.uniform2f(U.uSpan, boxW / boxH, spanY);
    gl.uniform1f(U.uTime, time);
    gl.uniform2f(U.uMouse, mouse[0], mouse[1]);
    gl.uniform1f(U.uPush, push);
    gl.uniform1f(U.uShift, -(window.scrollY || 0) / Math.max(1, window.innerHeight) * 0.3);
    gl.uniform1f(U.uSat, sat);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /* Where a slab sits in the window, from its place in the page: a leaning board does not change the answer. */
  function place(el) {
    var x = 0, y = 0, n = el;
    while (n) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
    return { x: x - (window.scrollX || 0), y: y - (window.scrollY || 0), w: el.offsetWidth, h: el.offsetHeight };
  }

  function draw(now) {
    var time = typeof test.time === "number" ? test.time : T0 + (still.matches ? 0 : (frozen >= 0 ? frozen : now) / 1000);
    paint(sharp, canvas, 1, 1, time);
    if (frost && !frost.gl.isContextLost()) {
      paint(frost, frost.cv, (boxH + 2 * OVER) / boxH, 1.65, time);
      frost.cctx.drawImage(frost.cv, 0, 0);                // read the tiny picture once, then hand each slab its part
      frost.list.forEach(function (it) {
        var r = place(it.el);
        if (r.w < 2 || r.h < 2 || r.y > boxH + OVER || r.y + r.h < -OVER) return;
        var cw = Math.max(2, Math.round(r.w / frost.grain)), ch = Math.max(2, Math.round(r.h / frost.grain));
        if (it.c.width !== cw || it.c.height !== ch) { it.c.width = cw; it.c.height = ch; }
        it.ctx.fillStyle = "#08080b";
        it.ctx.fillRect(0, 0, cw, ch);
        it.ctx.drawImage(frost.copy, r.x / frost.kx, (r.y + OVER) / frost.ky, r.w / frost.kx, r.h / frost.ky, 0, 0, cw, ch);
      });
      if (!frost.on) { frost.on = true; root.classList.add("frost-on"); }   // the slabs stop blurring only once the frost is drawn
    }
    if (!shown) { shown = true; root.classList.add("gl-on"); }
  }

  /* Frames arriving late? Frost first, then a smaller picture, then a still one. */
  function pace(now) {
    var dt = lastTick ? now - lastTick : 0;
    lastTick = now;
    if (fixed || frozen >= 0 || still.matches || now < judgeFrom) return;   // the first two seconds are busy with loading: not judged
    if (dt <= 0 || dt > 250) return;                       // a pause (another tab, a long task) is not a slow frame
    if (skip > 0) { skip -= 1; return; }                   // nor are the first frames after a change
    slow += dt; counted += 1;
    if (counted < 30) return;
    var mean = slow / counted;
    slow = 0; counted = 0;
    if (before) {                                          // the picture was just made smaller: did frames arrive sooner?
      if (mean > before * 0.94) { step -= 1; settled = true; size(true); skip = 6; }   // no: it was not the picture. Put it back, and leave it
      before = 0;
    }
    if (mean > 22 && !frost && !noFrost && want !== "blur" && useFrost()) {
      remember(); size(true); judgeFrom = now + 1000;      // a second to settle before judging again
      return;
    }
    if (mean > 27 && !settled && step < STEPS.length - 1) { before = mean; step += 1; size(true); skip = 6; }
    else if (mean > 48 && (settled || step === STEPS.length - 1)) { frozen = now; }
  }

  function frame(now) {
    raf = 0;
    if (!sharp || sharp.gl.isContextLost()) return;
    pace(now);
    var busy = now - stirred < 1500;                       // the mouse moved a moment ago: full speed
    if (now - lastDraw >= (busy ? 15 : 31)) {              // otherwise about 30 pictures a second is plenty
      lastDraw = now;
      mouse[0] += (aim[0] - mouse[0]) * 0.06;
      mouse[1] += (aim[1] - mouse[1]) * 0.06;
      push += (pushAim - push) * 0.05;
      size(false);
      draw(now);
    }
    if (!still.matches && frozen < 0) raf = requestAnimationFrame(frame);
  }

  function start() { if (!raf && sharp) raf = requestAnimationFrame(frame); }

  sharp = make(canvas);
  if (!sharp) return;
  if (want === "frost" || (want !== "blur" && !fixed && recall())) useFrost();
  size(true);
  lastDraw = clock();
  draw(lastDraw);                                          // the first picture now, before the page is first shown
  start();

  window.addEventListener("resize", function () { if (sharp) { size(false); start(); } });
  window.addEventListener("scroll", function () { if (still.matches || frozen >= 0) start(); }, { passive: true });
  window.addEventListener("load", start);                  // a still page: draw once more when fonts and pictures have settled the layout
  if (still.addEventListener) still.addEventListener("change", start);

  /* The surface rises a little under a mouse. Fingers scroll; they don't push. */
  window.addEventListener("pointermove", function (ev) {
    if (ev.pointerType && ev.pointerType !== "mouse" && ev.pointerType !== "pen") return;
    var w = window.innerWidth, h = window.innerHeight;
    aim[0] = (ev.clientX - 0.5 * w) / h * 1.7;
    aim[1] = -(ev.clientY - 0.5 * h) / h * 1.7;
    pushAim = still.matches ? 0 : 0.2;
    stirred = clock();
  }, { passive: true });
  document.addEventListener("mouseleave", function () { pushAim = 0; });

  canvas.addEventListener("webglcontextlost", function (ev) {
    ev.preventDefault();
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
  });
  canvas.addEventListener("webglcontextrestored", function () {
    sharp = make(canvas);
    if (sharp) { size(true); start(); }
  });
})();
