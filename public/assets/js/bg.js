/* The metal behind the glass.
   A slow height field of folded sine waves, shaded as polished metal in a dark studio:
   one low light it reflects sharply on one side and softly on the other, a second warm
   one from below, and a thin oil-film tint where the surface turns away.
   No textures and no noise tables, so it is the same picture on every graphics card.

   It looks after the machine it runs on: the picture is drawn at a modest size and
   stretched, at half speed while nothing is happening, and smaller still on a slow
   graphics card. If even that is too slow it stops moving and stays as a still. */
(function () {
  "use strict";

  var canvas = document.getElementById("bg");
  if (!canvas || !window.requestAnimationFrame) return;

  var root = document.documentElement;
  var still = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  var T0 = 30;                                             // where in the flow the page opens
  var STEPS = [1, 0.75, 0.56, 0.42];                       // picture size, from full to smallest
  var test = window.__bg || {};                            // set only by the test scripts in tools/:
  var fixed = test.fixed === true;                         //   fixed: never shrink, never stop
                                                           //   time:  hold the flow at this many seconds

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
    "uniform vec2 uRes; uniform float uTime; uniform vec2 uMouse; uniform float uPush; uniform float uShift;",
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
    "  vec2 uv=(gl_FragCoord.xy-0.5*uRes)/uRes.y; vec2 p=uv*1.7+vec2(0.0,uShift); float e=0.006;",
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
    "  gl_FragColor=vec4(col,1.0);",
    "}"
  ].join("\n");

  var gl = null, prog = null, U = {}, raf = 0, shown = false, frozen = -1;   // frozen: the moment it stopped, or -1
  var mouse = [0.3, 0.1], aim = [0.3, 0.1], push = 0, pushAim = 0, stirred = -1e9;
  var lastW = 0, lastH = 0, lastDraw = 0, lastTick = 0, step = 0, slow = 0, counted = 0;

  function compile(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { gl.deleteShader(s); return null; }
    return s;
  }

  function init() {
    var opts = { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "low-power" };
    try { gl = canvas.getContext("webgl", opts) || canvas.getContext("experimental-webgl", opts); } catch (err) { gl = null; }
    if (!gl) return false;
    gl.getExtension("OES_standard_derivatives");
    var vs = compile(gl.VERTEX_SHADER, VERT), fs = compile(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return false;
    prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
    gl.useProgram(prog);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, "a");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    ["uRes", "uTime", "uMouse", "uPush", "uShift"].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
    lastW = lastH = 0;
    return true;
  }

  /* The drawing surface: at most about 1.1 million pixels, fewer on a slow graphics card. */
  function size(force) {
    var w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    if (!force && w === lastW && Math.abs(h - lastH) < 120) return;   // a phone's address bar sliding away is not a resize
    lastW = w; lastH = h;
    var scale = Math.min(Math.min(window.devicePixelRatio || 1, 1.5), Math.sqrt(1.1e6 / (w * h))) * STEPS[step];
    canvas.width = Math.max(2, Math.round(w * scale));
    canvas.height = Math.max(2, Math.round(h * scale));
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  function draw(now) {
    gl.uniform2f(U.uRes, canvas.width, canvas.height);
    gl.uniform1f(U.uTime, typeof test.time === "number" ? test.time : T0 + (still.matches ? 0 : (frozen >= 0 ? frozen : now) / 1000));
    gl.uniform2f(U.uMouse, mouse[0], mouse[1]);
    gl.uniform1f(U.uPush, push);
    gl.uniform1f(U.uShift, -(window.scrollY || 0) / Math.max(1, window.innerHeight) * 0.3);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!shown) { shown = true; root.classList.add("gl-on"); }
  }

  /* Frames arriving late? Draw smaller. Still late at the smallest size? Stop moving. */
  function pace(now) {
    var dt = lastTick ? now - lastTick : 0;
    lastTick = now;
    if (fixed || frozen >= 0 || still.matches || now < 2000) return;   // the first two seconds are busy with loading: not judged
    if (dt <= 0 || dt > 250) return;                       // a pause (another tab, a long task) is not a slow frame
    slow += dt; counted += 1;
    if (counted < 30) return;
    var mean = slow / counted;
    slow = 0; counted = 0;
    if (mean > 27 && step < STEPS.length - 1) { step += 1; size(true); }
    else if (mean > 48 && step === STEPS.length - 1) { frozen = now; }
  }

  function frame(now) {
    raf = 0;
    if (!gl || gl.isContextLost()) return;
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

  function start() { if (!raf && gl) raf = requestAnimationFrame(frame); }

  if (!init()) return;
  size(true);
  start();

  window.addEventListener("resize", function () { if (gl) { size(false); start(); } });
  window.addEventListener("scroll", function () { if (still.matches || frozen >= 0) start(); }, { passive: true });
  if (still.addEventListener) still.addEventListener("change", start);

  /* The surface rises a little under a mouse. Fingers scroll; they don't push. */
  window.addEventListener("pointermove", function (ev) {
    if (ev.pointerType && ev.pointerType !== "mouse" && ev.pointerType !== "pen") return;
    var w = window.innerWidth, h = window.innerHeight;
    aim[0] = (ev.clientX - 0.5 * w) / h * 1.7;
    aim[1] = -(ev.clientY - 0.5 * h) / h * 1.7;
    pushAim = still.matches ? 0 : 0.2;
    stirred = window.performance ? performance.now() : 0;
  }, { passive: true });
  document.addEventListener("mouseleave", function () { pushAim = 0; });

  canvas.addEventListener("webglcontextlost", function (ev) {
    ev.preventDefault();
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
  });
  canvas.addEventListener("webglcontextrestored", function () { if (init()) { size(true); start(); } });
})();
