/* arshaon.com: light and motion core. No libraries.
   - one shared animation loop (window.__motion) that site.js also uses
   - #bg-gl      a slow aurora behind the whole page
   - .stage__gl  two linked rings of light in the hero:
                 the cool ring is the campaign, the warm ring is the page
   Everything here is decoration: if WebGL is missing the page still works. */
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  var reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

  // pointer, eased. x/y are -1..1 around the middle of the window, sx/sy are 0..1.
  var ptr = { x: 0, y: 0, sx: 0.72, sy: 0.3, tx: 0, ty: 0, tsx: 0.72, tsy: 0.3 };
  var ticks = [];
  window.__motion = {
    ptr: ptr,
    reduce: reduce,
    onFrame: function (fn) { ticks.push(fn); }
  };

  window.addEventListener('pointermove', function (ev) {
    if (ev.pointerType === 'touch') return;
    var w = window.innerWidth || 1, h = window.innerHeight || 1;
    ptr.tsx = ev.clientX / w;
    ptr.tsy = ev.clientY / h;
    ptr.tx = ptr.tsx * 2 - 1;
    ptr.ty = ptr.tsy * 2 - 1;
  }, { passive: true });

  // ---------- tiny WebGL helpers ----------

  function getContext(canvas, opts) {
    try {
      return canvas.getContext('webgl2', opts) || canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
    } catch (e) { return null; }
  }
  function compile(gl, type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { gl.deleteShader(s); return null; }
    return s;
  }
  function program(gl, vs, fs) {
    var v = compile(gl, gl.VERTEX_SHADER, vs), f = compile(gl, gl.FRAGMENT_SHADER, fs);
    if (!v || !f) return null;
    var p = gl.createProgram();
    gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
    return p;
  }

  // Colours come from the page's theme (CSS custom properties), so the light always matches the interface.
  function palette() {
    var cs = window.getComputedStyle(root);
    function v(name, d) {
      var p = cs.getPropertyValue(name).trim().split(/\s+/).map(Number);
      return p.length === 3 && isFinite(p[0]) && isFinite(p[1]) && isFinite(p[2]) ? p : d;
    }
    var gain = parseFloat(cs.getPropertyValue('--gl-b-gain'));
    return {
      deep: v('--gl-deep', [0.012, 0.024, 0.056]), mid: v('--gl-mid', [0.039, 0.071, 0.149]),
      band: v('--gl-band', [0.10, 0.33, 0.98]), crest: v('--gl-crest', [0.40, 0.80, 1.0]),
      warm: v('--gl-warm', [1.0, 0.58, 0.22]), mouse: v('--gl-mouse', [0.14, 0.36, 0.95]),
      dust: v('--gl-dust', [0.55, 0.72, 1.0]),
      aLo: v('--gl-a-lo', [0.16, 0.40, 1.0]), aHi: v('--gl-a-hi', [0.55, 0.88, 1.0]), aHot: v('--gl-a-hot', [0.90, 0.98, 1.0]),
      bLo: v('--gl-b-lo', [1.0, 0.44, 0.14]), bHi: v('--gl-b-hi', [1.0, 0.76, 0.44]), bHot: v('--gl-b-hot', [1.0, 0.94, 0.84]),
      bGain: isFinite(gain) ? gain : 1.35
    };
  }
  var pal = palette();

  var PREC = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n';

  // ---------- 1. aurora ----------

  var BG_VS = 'attribute vec2 aPos;void main(){gl_Position=vec4(aPos,0.0,1.0);}';
  var BG_FS = PREC + [
    'uniform vec2 uRes;uniform float uTime;uniform vec2 uMouse;uniform float uScroll;',
    'uniform vec3 uDeep;uniform vec3 uMid;uniform vec3 uBand;uniform vec3 uCrest;uniform vec3 uWarm;uniform vec3 uMouseC;',
    'float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}',
    'float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);',
    ' return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x),mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x),f.y);}',
    'float fbm(vec2 p){float a=0.5,s=0.0;for(int i=0;i<4;i++){s+=a*noise(p);p=p*2.03+vec2(17.3,9.1);a*=0.5;}return s;}',
    'void main(){',
    ' vec2 p0=(gl_FragCoord.xy-0.5*uRes)/uRes.y;',
    ' vec2 p=p0;p.y-=uScroll*0.18;',
    ' float t=uTime*0.03;',
    ' vec2 q=vec2(fbm(p*1.2+vec2(0.0,t)),fbm(p*1.2+vec2(5.2,-t*0.8)));',
    ' float f=fbm(p*1.5+q*1.7+vec2(t*0.7,0.0));',
    ' float band=sin((p.x*1.1-p.y*1.5+q.x*1.6)*2.6+t*5.0)*0.5+0.5;',
    ' band=pow(band,4.0);',
    ' vec3 col=mix(uDeep,uMid,smoothstep(0.25,0.85,f));',
    ' col+=uBand*band*(0.07+0.26*f)*smoothstep(1.25,0.1,length(p0-vec2(0.45,0.22)));',
    ' col+=uCrest*pow(f,5.0)*0.14;',
    ' col+=uWarm*0.05*smoothstep(0.9,0.0,length(p0-vec2(0.75,-0.55)));',
    ' vec2 m=(uMouse-0.5*uRes)/uRes.y;float d=length(p0-m);',
    ' col+=uMouseC*0.16*exp(-d*d*7.0);',
    ' col*=1.0-0.30*smoothstep(0.55,1.35,length(p0*vec2(0.85,1.1)));',
    ' col+=(hash(gl_FragCoord.xy+fract(uTime))-0.5)/255.0*1.6;',
    ' gl_FragColor=vec4(col,1.0);',
    '}'
  ].join('\n');

  function initBg() {
    var c = doc.getElementById('bg-gl');
    if (!c) return null;
    var gl = getContext(c, { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
    if (!gl) return null;
    var prog = program(gl, BG_VS, BG_FS);
    if (!prog) return null;
    gl.useProgram(prog);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    var uRes = gl.getUniformLocation(prog, 'uRes'), uTime = gl.getUniformLocation(prog, 'uTime'),
        uMouse = gl.getUniformLocation(prog, 'uMouse'), uScroll = gl.getUniformLocation(prog, 'uScroll');
    var C = {};
    ['uDeep', 'uMid', 'uBand', 'uCrest', 'uWarm', 'uMouseC'].forEach(function (n) { C[n] = gl.getUniformLocation(prog, n); });
    var lost = false;
    c.addEventListener('webglcontextlost', function (e) { e.preventDefault(); lost = true; root.classList.remove('gl-bg'); });

    var quality = 1;
    function size() {
      var vw = window.innerWidth, vh = window.innerHeight;
      var s = Math.min(1, 900 / Math.max(vw, vh)) * quality; // smooth gradients: a small buffer is plenty
      var w = Math.max(2, Math.round(vw * s)), h = Math.max(2, Math.round(vh * s));
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; gl.viewport(0, 0, w, h); }
    }
    function draw(t) {
      if (lost) return;
      gl.uniform2f(uRes, c.width, c.height);
      gl.uniform1f(uTime, t);
      gl.uniform2f(uMouse, ptr.sx * c.width, (1 - ptr.sy) * c.height);
      gl.uniform1f(uScroll, (window.pageYOffset || 0) / Math.max(1, window.innerHeight));
      gl.uniform3fv(C.uDeep, pal.deep); gl.uniform3fv(C.uMid, pal.mid); gl.uniform3fv(C.uBand, pal.band);
      gl.uniform3fv(C.uCrest, pal.crest); gl.uniform3fv(C.uWarm, pal.warm); gl.uniform3fv(C.uMouseC, pal.mouse);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    size();
    return { size: size, draw: draw, lower: function () { quality *= 0.55; size(); } };
  }

  // ---------- 2. two linked rings of light ----------
  // Ring 0 lies in the XY plane around (-0.5, 0, 0); ring 1 in the XZ plane around (+0.5, 0, 0).
  // Each passes through the middle of the other, so they are linked and cannot be pulled apart.

  var LK_VS = [
    'attribute vec4 aA;',   // x: place around the ring 0..1, y: strand 0..1, z: ring 0|1, w: kind (0 thread, 1 spark, 2 haze, 3 dust)
    'attribute vec4 aB;',   // four random numbers (for a thread, w is fixed per strand)
    'uniform mat3 uRot;uniform vec2 uRes;uniform vec2 uCenter;uniform float uUnit;uniform float uTime;uniform float uPx;uniform float uBoot;uniform float uFade;uniform vec2 uBoost;',
    'uniform vec4 uQ;uniform vec4 uQ2;',     // shape: tube radius, thread size, thread light, twists | far-side light, haze light, second ring gain
    'uniform vec3 uALo;uniform vec3 uAHi;uniform vec3 uAHot;uniform vec3 uBLo;uniform vec3 uBHi;uniform vec3 uBHot;uniform vec3 uDust;',
    'varying vec3 vCol;varying float vA;varying float vSoft;',
    'const float TAU=6.2831853;',
    'void main(){',
    ' float ring=aA.z;float kind=aA.w;',
    ' float dir=1.0-2.0*ring;',
    ' float lap=aA.x;',
    ' if(kind>0.5)lap+=uTime*0.014*dir*(0.6+0.8*aB.y);',            // sparks and haze drift round; threads stay put and the light moves
    ' lap+=(1.0-uBoot)*(aB.x-0.5)*0.5;',
    ' float th=lap*TAU;float c=cos(th),s=sin(th);',
    ' vec3 N=mix(vec3(c,s,0.0),vec3(c,0.0,s),ring);',
    ' vec3 B=mix(vec3(0.0,0.0,1.0),vec3(0.0,1.0,0.0),ring);',
    ' vec3 C=vec3(ring-0.5,0.0,0.0);',
    ' float tw=aB.w*TAU+uTime*0.05;float rad=uQ.x*(1.2+2.6*aB.z*aB.z);',
    ' if(kind<0.5){tw=th*uQ.w+aA.y*TAU+uTime*0.16*dir;rad=uQ.x*(0.34+0.66*aB.w);}',
    ' else if(kind<1.5){tw=aB.w*TAU+uTime*0.3*(aB.x-0.5);rad=uQ.x*(0.2+1.7*aB.z);}',
    ' vec3 p=C+N+(N*cos(tw)+B*sin(tw))*rad;',
    ' if(kind>2.5){p=(aB.xyz-0.5)*vec3(4.8,3.3,3.3);p+=0.10*sin(uTime*0.11+aB.zxy*TAU);}',
    ' float k=1.0-uBoot;p+=(aB.xyz-0.5)*2.8*k*k;',
    ' vec3 q=uRot*p;',
    ' float persp=4.4/(4.4-q.z);',
    ' vec2 scr=uCenter+vec2(q.x,-q.y)*uUnit*persp;',
    ' gl_Position=vec4(scr.x/uRes.x*2.0-1.0,1.0-scr.y/uRes.y*2.0,0.0,1.0);',
    ' float near=clamp(q.z*0.42+0.5,0.0,1.0);',
    ' float spread=1.0+abs(q.z+0.05)*0.75;',                      // a touch out of focus toward the front and the back
    ' float sz=uQ.y;float a=uQ.z;',
    ' if(kind>2.5){sz=1.4;a=0.30;}else if(kind>1.5){sz=14.0;a=uQ2.y;}else if(kind>0.5){sz=1.1+2.2*aB.x*aB.x;a=0.75;}',
    ' float bo=mix(uBoost.x,uBoost.y,ring);float ot=mix(uBoost.y,uBoost.x,ring);',
    ' if(kind>2.5){bo=0.0;ot=0.0;}',
    ' gl_PointSize=max(1.0,sz*persp*spread*uPx*(1.0+0.14*bo));',
    ' a*=mix(uQ2.x,1.0,near*near);',
    ' a/=mix(1.0,spread*spread,0.6);',
    ' float head=fract(dir*uTime*0.05);float lapN=fract(lap);',
    ' float d1=fract((head-lapN)*dir);float d2=fract((head+0.5-lapN)*dir);',
    ' float comet=max(pow(1.0-d1,10.0),pow(1.0-d2,10.0));',
    ' float wave=0.5+0.5*sin(TAU*(lap*(2.0+floor(aB.w*4.0))-uTime*dir*(0.05+0.06*aB.w))+aA.y*37.0);',
    ' float light=0.34+0.9*wave*wave*wave+2.2*comet;',
    ' if(kind>0.5)light=(0.25+0.75*pow(0.5+0.5*sin(uTime*(1.2+aB.y*3.4)+aB.x*50.0),2.0))*(1.0+2.0*comet);',
    ' vec3 lo=mix(uALo,uBLo,ring);',
    ' vec3 hi=mix(uAHi,uBHi,ring);',
    ' vec3 hot=mix(uAHot,uBHot,ring);',
    ' vec3 col=mix(lo,hi,near);',
    ' if(kind>2.5){col=uDust;comet=0.0;light=0.5+0.5*sin(uTime*(0.5+aB.y)+aB.x*40.0);}',
    ' col=mix(col,hot,clamp(comet*0.8+wave*wave*wave*0.25*step(kind,0.5),0.0,1.0));',
    ' vA=a*light*uFade*smoothstep(0.0,0.4,uBoot)*mix(1.0,uQ2.z,ring)*(1.0+0.85*bo)*(1.0-0.5*ot*(1.0-bo));',
    ' vCol=col;vSoft=clamp((spread-1.0)*1.4,0.0,1.0);',
    '}'
  ].join('\n');
  var LK_FS = PREC + [
    'varying vec3 vCol;varying float vA;varying float vSoft;',
    'void main(){',
    ' float r=length(gl_PointCoord-0.5)*2.0;',
    ' float core=smoothstep(1.0,0.0,r);core*=core;',
    ' float disc=smoothstep(1.0,0.70,r)*(0.70+0.30*r);',           // a soft lens disc when out of focus
    ' vec3 c=vCol*vA*mix(core,disc,vSoft*0.6);',
    // The alpha is never below the colour, as a premultiplied canvas requires. Light written with alpha 0
    // looks the same in most browsers but is undefined, and some drawing paths drop it.
    ' gl_FragColor=vec4(c,min(1.0,max(c.r,max(c.g,c.b))));',
    '}'
  ].join('\n');

  function rotX(a) { var c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; }
  function rotY(a) { var c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; }
  function rotZ(a) { var c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; }
  function mul(a, b) {                                       // row-major 3 x 3
    var o = new Array(9);
    for (var r = 0; r < 3; r++) for (var c = 0; c < 3; c++) {
      o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
    }
    return o;
  }

  function initStage() {
    var stage = doc.getElementById('stage');
    if (!stage) return null;
    var c = stage.querySelector('.stage__gl');
    if (!c) return null;
    var gl = getContext(c, { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
    if (!gl) return null;
    var prog = program(gl, LK_VS, LK_FS);
    if (!prog) return null;
    gl.useProgram(prog);

    var small = window.innerWidth < 720;
    var STRANDS = 6;
    var PER = small ? 520 : 900;                               // points along each thread
    var SPARK = small ? 900 : 1700, HAZE = small ? 320 : 520, DUST = small ? 300 : 520;
    var N = 2 * STRANDS * PER + SPARK + HAZE + DUST;
    var A = new Float32Array(N * 4), Bv = new Float32Array(N * 4);
    var n = 0;
    function put(lap, strand, ring, kind, w) {
      A[n * 4] = lap; A[n * 4 + 1] = strand; A[n * 4 + 2] = ring; A[n * 4 + 3] = kind;
      Bv[n * 4] = Math.random(); Bv[n * 4 + 1] = Math.random(); Bv[n * 4 + 2] = Math.random(); Bv[n * 4 + 3] = w;
      n++;
    }
    for (var ring = 0; ring < 2; ring++) {
      for (var sidx = 0; sidx < STRANDS; sidx++) {
        var w = (sidx + 0.5) / STRANDS;                       // how far out this thread runs, and how fast its light moves
        for (var i = 0; i < PER; i++) put((i + Math.random() * 0.7) / PER, sidx / STRANDS + ring * 0.07, ring, 0, w);
      }
    }
    for (i = 0; i < SPARK; i++) put(Math.random(), 0, i & 1, 1, Math.random());
    for (i = 0; i < HAZE; i++) put(Math.random(), 0, i & 1, 2, Math.random());
    for (i = 0; i < DUST; i++) put(Math.random(), 0, i & 1, 3, Math.random());
    function attrib(name, data) {
      var b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      var loc = gl.getAttribLocation(prog, name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 0, 0);
    }
    attrib('aA', A);
    attrib('aB', Bv);

    var U = {};
    ['uRot', 'uRes', 'uCenter', 'uUnit', 'uTime', 'uPx', 'uBoot', 'uFade', 'uBoost', 'uQ', 'uQ2', 'uALo', 'uAHi', 'uAHot', 'uBLo', 'uBHi', 'uBHot', 'uDust'].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.clearColor(0, 0, 0, 0);

    // labels that ride on the rings
    var tags = [];
    Array.prototype.forEach.call(stage.querySelectorAll('[data-ring]'), function (el) {
      tags.push({
        el: el,
        ring: +el.getAttribute('data-ring'),
        th: (+el.getAttribute('data-lap')) * Math.PI * 2,
        ox: +(el.getAttribute('data-ox') || 0),
        oy: +(el.getAttribute('data-oy') || 0),
        hw: 60, hh: 22
      });
    });
    var boost = [0, 0], boostTo = [0, 0];
    tags.forEach(function (g) {
      var on = function () { boostTo[g.ring] = 1; }, off = function () { boostTo[g.ring] = 0; };
      g.el.addEventListener('pointerenter', on);
      g.el.addEventListener('pointerleave', off);
      g.el.addEventListener('focus', on);
      g.el.addEventListener('blur', off);
    });

    // drag to turn: the rings follow the pointer, keep a little momentum, then settle back where they were
    var drag = { on: false, id: -1, x: 0, y: 0, t: 0, by: 0, ax: 0, vby: 0, vax: 0 };
    if (!reduce) {
      stage.addEventListener('pointerdown', function (ev) {
        if (ev.button || (ev.target.closest && ev.target.closest('a'))) return;
        drag.on = true; drag.id = ev.pointerId; drag.x = ev.clientX; drag.y = ev.clientY; drag.t = performance.now();
        drag.vby = 0; drag.vax = 0;
        try { stage.setPointerCapture(ev.pointerId); } catch (e) { /* older browsers: the drag simply ends at the edge */ }
        stage.classList.add('is-drag');
        stage.classList.add('was-turned');
      });
      stage.addEventListener('pointermove', function (ev) {
        if (!drag.on || ev.pointerId !== drag.id) return;
        var now = performance.now(), dt = Math.max(0.004, (now - drag.t) / 1000);
        var dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
        drag.x = ev.clientX; drag.y = ev.clientY; drag.t = now;
        drag.by += dx * 0.009;
        drag.vby = Math.max(-9, Math.min(9, dx * 0.009 / dt));
        if (ev.pointerType !== 'touch') {                       // on a touch screen, up and down is for scrolling the page
          drag.ax = Math.max(-0.7, Math.min(0.7, drag.ax + dy * 0.006));
          drag.vax = Math.max(-6, Math.min(6, dy * 0.006 / dt));
        }
      });
      var endDrag = function (ev) {
        if (!drag.on || ev.pointerId !== drag.id) return;
        drag.on = false;
        if (performance.now() - drag.t > 90) { drag.vby = 0; drag.vax = 0; }   // held still before letting go: no throw
        stage.classList.remove('is-drag');
      };
      stage.addEventListener('pointerup', endDrag);
      stage.addEventListener('pointercancel', endDrag);
    }

    var BLEED = 0.22;                                          // the canvas is larger than the stage on every side
    var geo = { w: 0, h: 0, dpr: 1, unit: 1, wide: true, ox: 0, oy: 0 };
    // How far the threads reach from the middle of the scene over the whole slow sway, in units.
    // Worked out from the two resting poses below, so the rings are sized to stay on the screen.
    var REACH_BOX = { l: 1.18, r: 1.59, t: 1.45, b: 1.60 };    // desktop pose (the right side allows for the pointer's tilt)
    var REACH_BAND = { l: 1.71, r: 1.53, t: 1.08, b: 1.07 };   // phone pose
    function size() {
      var W = stage.clientWidth, H = stage.clientHeight;
      if (!W || !H) return;
      var dpr = Math.min(cap, window.devicePixelRatio || 1);
      var cw = Math.round(W * (1 + 2 * BLEED) * dpr), ch = Math.round(H * (1 + 2 * BLEED) * dpr);
      if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; gl.viewport(0, 0, cw, ch); }
      geo.w = W; geo.h = H; geo.dpr = dpr;
      for (var i = 0; i < tags.length; i++) { tags[i].hw = tags[i].el.offsetWidth / 2 || 60; tags[i].hh = tags[i].el.offsetHeight / 2 || 22; }
      geo.wide = W / H < 1.35;                                 // a tall box (desktop) or a wide band (phone)
      if (geo.wide) {
        // the rings may spill past the stage into the page margin on the right, but never past the edge of the screen
        var R = REACH_BOX, box = stage.getBoundingClientRect();
        var room = W + Math.max(0, doc.documentElement.clientWidth - box.right) - 14;
        geo.unit = Math.min(W / 2.62, H / 2.1, room / (R.l + R.r));
        geo.ox = Math.max(R.l * geo.unit, Math.min(W / 2, room - R.r * geo.unit));
        geo.oy = H / 2;
      } else {
        // the band is as wide as the screen: fit both rings inside it, clear of the bar above and the text below
        var Rb = REACH_BAND;
        geo.unit = Math.min((W - 16) / (Rb.l + Rb.r), (H + 8) / (Rb.t + Rb.b));
        geo.ox = W / 2 + (Rb.l - Rb.r) / 2 * geo.unit;
        geo.oy = H / 2 + (Rb.t - Rb.b) / 2 * geo.unit;
      }
    }
    var lost = false;
    c.addEventListener('webglcontextlost', function (e) { e.preventDefault(); lost = true; root.classList.remove('gl-stage'); });

    var t0 = null, cap = 2, prevT = null;
    function draw(t) {
      if (lost || !geo.w) return;
      if (t0 === null) t0 = t;
      var W = geo.w, H = geo.h, d = geo.dpr, unit = geo.unit;
      var boot = reduce ? 1 : Math.min(1, Math.max(0, (t - t0 - 0.1) / 2.6));
      boot = 1 - Math.pow(1 - boot, 3);
      var sc = Math.min(1, Math.max(0, (window.pageYOffset || 0) / Math.max(1, window.innerHeight * 0.9)));
      var dt = prevT === null ? 0.016 : Math.min(0.05, Math.max(0, t - prevT));
      prevT = t;
      if (!drag.on) {                                          // a soft spring home, with whatever speed the hand left behind
        drag.vby += (-5.0 * drag.by - 2.6 * drag.vby) * dt;
        drag.vax += (-7.0 * drag.ax - 3.4 * drag.vax) * dt;
        drag.by += drag.vby * dt;
        drag.ax += drag.vax * dt;
      }
      var ease = 1 - Math.exp(-8 * dt);
      boost[0] += (boostTo[0] - boost[0]) * ease;
      boost[1] += (boostTo[1] - boost[1]) * ease;
      // the resting pose (a tall box on desktop, a wide band on phones), a slow sway, the pointer, the scroll, and the hand
      var ax = (geo.wide ? 0.86 : 0.80) + 0.07 * Math.sin(t * 0.17 + 1.3) - ptr.y * 0.16 + drag.ax;
      var by = (geo.wide ? -0.72 : 0.50) + 0.24 * Math.sin(t * 0.21) + ptr.x * 0.30 + sc * 0.9 + drag.by;
      var gz = (geo.wide ? -0.24 : -0.30) + 0.035 * Math.sin(t * 0.13 + 0.6);
      var M = mul(rotZ(gz), mul(rotX(ax), rotY(by)));
      // While a hand is turning them the rings step back a little, so a ring swinging toward you stays clear of the words.
      var turn = Math.min(1, (Math.abs(drag.by) + 0.8 * Math.abs(drag.ax)) / 0.9);
      turn = turn * turn * (3 - 2 * turn);
      unit *= 1 - (geo.wide ? 0.26 : 0.33) * turn;
      var cx = geo.ox + ptr.x * 10, cy = geo.oy + ptr.y * 7 - sc * 34;

      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniformMatrix3fv(U.uRot, false, [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]]);
      gl.uniform2f(U.uRes, c.width, c.height);
      gl.uniform2f(U.uCenter, (W * BLEED + cx) * d, (H * BLEED + cy) * d);
      gl.uniform1f(U.uUnit, unit * d);
      gl.uniform1f(U.uTime, t);
      gl.uniform1f(U.uPx, d * Math.max(0.62, Math.min(1.15, unit / 180)));
      gl.uniform1f(U.uBoot, boot);
      gl.uniform1f(U.uFade, 1 - 0.7 * sc);
      gl.uniform2f(U.uBoost, boost[0], boost[1]);
      gl.uniform4f(U.uQ, 0.09, 2.3, 1.0, 2.0);
      gl.uniform4f(U.uQ2, 0.5, 0.05, pal.bGain, 0);
      gl.uniform3fv(U.uALo, pal.aLo); gl.uniform3fv(U.uAHi, pal.aHi); gl.uniform3fv(U.uAHot, pal.aHot);
      gl.uniform3fv(U.uBLo, pal.bLo); gl.uniform3fv(U.uBHi, pal.bHi); gl.uniform3fv(U.uBHot, pal.bHot);
      gl.uniform3fv(U.uDust, pal.dust);
      gl.drawArrays(gl.POINTS, 0, N);

      for (var i = 0; i < tags.length; i++) {
        var g = tags[i], ct = Math.cos(g.th), sn = Math.sin(g.th);
        var px = (g.ring ? 0.5 : -0.5) + ct, py = g.ring ? 0 : sn, pz = g.ring ? sn : 0;
        var qx = M[0] * px + M[1] * py + M[2] * pz, qy = M[3] * px + M[4] * py + M[5] * pz, qz = M[6] * px + M[7] * py + M[8] * pz;
        var pp = 4.4 / (4.4 - qz), k = unit / 180;
        var x = cx + qx * unit * pp + g.ox * k, y = cy - qy * unit * pp + g.oy * k;
        x = Math.min(W - g.hw + 16, Math.max(g.hw, x));          // labels never leave the stage, so they cannot sit on the headline
        y = Math.min(H - g.hh + 30, Math.max(g.hh, y));
        var near = Math.min(1, Math.max(0, qz * 0.42 + 0.5));
        g.el.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0) translate(-50%,-50%) scale(' + (0.94 + 0.06 * near).toFixed(3) + ')';
        g.el.style.opacity = ((0.86 + 0.14 * near) * Math.min(1, Math.max(0, boot * 2.4 - 1.2)) * (1 - sc)).toFixed(3);
      }
    }
    size();
    return {
      size: size, draw: draw, el: stage,
      lower: function () { cap = 1; size(); }
    };
  }

  // ---------- run ----------

  var bg = null, st = null, stageVisible = true, frameNo = 0, last = 0, running = false;
  var level = 0, acc = 0, accN = 0, bgStill = false;      // slow device: lower the aurora, thin the rings, then hold the aurora still

  function frame(now) {
    if (!running) return;
    var t = now / 1000;
    var dt = Math.min(0.05, t - last || 0.016);
    last = t;
    var k = 1 - Math.pow(0.001, dt);                         // eased follow, independent of frame rate
    ptr.x += (ptr.tx - ptr.x) * k; ptr.y += (ptr.ty - ptr.y) * k;
    ptr.sx += (ptr.tsx - ptr.sx) * k; ptr.sy += (ptr.tsy - ptr.sy) * k;
    frameNo++;
    if (frameNo > 30) {
      acc += dt; accN++;
      if (accN === 60) {
        if (acc / 60 > 0.042 && level < 3) {                // slower than about 24 frames a second
          level++;
          if (level === 1 && bg) bg.lower();
          if (level === 2 && st) st.lower();
          if (level === 3) bgStill = true;
        }
        acc = 0; accN = 0;
      }
    }
    if (bg && !bgStill && (frameNo & 1)) bg.draw(t);         // the aurora moves slowly: every other frame
    if (st && stageVisible) st.draw(t);
    for (var i = 0; i < ticks.length; i++) ticks[i](t, dt);
    requestAnimationFrame(frame);
  }
  function start() { if (running || reduce || doc.hidden) return; running = true; last = 0; requestAnimationFrame(frame); }
  function stop() { running = false; }
  function still() {                                         // reduced motion: one quiet frame, no loop
    if (bg) bg.draw(8);
    if (st) st.draw(12);
  }
  window.__motion.retheme = function () {                    // the theme's colours changed: read them again
    pal = palette();
    if (reduce) still();
  };

  function boot() {
    bg = initBg();
    if (bg) root.classList.add('gl-bg');
    st = initStage();
    if (st) root.classList.add('gl-stage');

    var onResize = function () { if (bg) bg.size(); if (st) st.size(); if (reduce) still(); };
    window.addEventListener('resize', onResize, { passive: true });
    if (st && 'ResizeObserver' in window) new ResizeObserver(onResize).observe(st.el);
    if (st && 'IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { stageVisible = es[0].isIntersecting; }, { rootMargin: '120px' }).observe(st.el);
    }
    doc.addEventListener('visibilitychange', function () { if (doc.hidden) stop(); else start(); });

    if (reduce) { still(); setTimeout(still, 600); } else start();
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
