'use strict';
/* =====================================================================================
   Where Your Heart Is · studio v2 · core: music structure, eased tracks, edit model,
   transitions, camera path, speed table (when particles fall off), rig travel.
   ===================================================================================== */
const BPM = 133.92, BEAT = 60 / BPM, BAR = 4 * BEAT, T0 = 0.36, DUR = 178.4;
const barT = n => T0 + n * BAR;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const easeIO = x => { x = clamp(x, 0, 1); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const easeOut = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
const fmt = t => { t = Math.max(0, t); const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s.toFixed(2).padStart(5, '0')}`; };

/* 14 phrases of the song (bars). Drop 1 = bar 22 (0:39.79), Drop 2 = bar 94 (2:48.82). */
const PH = [[-2, 6, 'Intro'], [6, 14, 'Tease A'], [14, 20, 'Tease B'], [20, 22, 'Gap'], [22, 30, 'Drop 1 · A'], [30, 38, 'Drop 1 · B'], [38, 46, 'Drop 1 · C'], [46, 54, 'Drop 1 · D'],
  [54, 62, 'Breakdown A'], [62, 70, 'Breakdown B'], [70, 78, 'Breakdown C'], [78, 86, 'Breakdown D'], [86, 94, 'Build'], [94, 100, 'Drop 2']];
const phStart = k => k <= 0 ? 0 : barT(PH[k][0]), phEnd = k => k >= PH.length - 1 ? DUR + 1 : barT(PH[k][1]);
const phIdx = t => { for (let k = 0; k < PH.length; k++) if (t < phEnd(k)) return k; return PH.length - 1; };
const phNamed = re => PH.findIndex(p => re.test(p[2]));
function worldTime(t) {   // slow-motion world: 8% in the gap, ramps down through the build
  const g0 = barT(20), g1 = barT(22), b0 = barT(86), b1 = barT(94), L = b1 - b0;
  let w = Math.min(t, g0); if (t > g0) w += .08 * (Math.min(t, g1) - g0); if (t > g1) w += Math.min(t, b0) - g1;
  if (t > b0) { const x = Math.min(t, b1) - b0; w += x - .65 * x * x / (2 * L); } if (t > b1) w += t - b1; return w;
}

/* ===== After Effects-style temporal ease: speed is zero at each key, "influence" is the handle length ===== */
function bez(u, o, i) {
  if (u <= 0) return 0; if (u >= 1) return 1;
  const x1 = clamp(o, 0, 1), x2 = 1 - clamp(i, 0, 1), bx = s => 3 * (1 - s) * (1 - s) * s * x1 + 3 * (1 - s) * s * s * x2 + s * s * s;
  let lo = 0, hi = 1; for (let k = 0; k < 24; k++) { const s = (lo + hi) / 2; if (bx(s) < u) lo = s; else hi = s; }
  const s = (lo + hi) / 2; return 3 * (1 - s) * s * s + s * s * s;
}
function track(keys) {   // keys: [{t, v, o, i}] → value at time t (numbers or arrays), eased between keys
  keys.sort((a, b) => a.t - b.t); const n = keys.length;
  return t => {
    if (t <= keys[0].t) return keys[0].v; if (t >= keys[n - 1].t) return keys[n - 1].v;
    let j = 0; while (j < n - 2 && t >= keys[j + 1].t) j++;
    const a = keys[j], b = keys[j + 1], span = b.t - a.t; if (span < 1e-6) return b.v;
    const p = bez((t - a.t) / span, a.o, b.i);
    return Array.isArray(a.v) ? a.v.map((x, q) => lerp(x, b.v[q], p)) : lerp(a.v, b.v, p);
  };
}
/* One key pair per phrase (start value → end value), eased changes across every phrase boundary.
   A change starts a quarter of the ease length before the downbeat and lands three quarters after it. */
function phraseTrack(startV, endV, inner) {
  const fx = EDIT.fx, len = fx.ease * BEAT, lead = .25 * len, tail = .75 * len, inf = fx.infl / 100, keys = [];
  for (let k = 0; k < PH.length; k++) {
    const a = k === 0 ? 0 : phStart(k) + tail, b = k === PH.length - 1 ? DUR + 2 : phEnd(k) - lead, ie = (inner && inner(k)) || [inf, inf];
    keys.push({ t: a, v: startV(k), o: ie[0], i: inf });
    if (b > a + .05) keys.push({ t: b, v: endV(k), o: inf, i: ie[1] });
  }
  return track(keys);
}

/* ===== edit model ===== */
const SUBJ_BUILTIN = { nebula: 'Particle nebula', title: 'Title · WHERE YOUR HEART IS', js: 'Title · JOHN SUMMIT', eo: 'Title · EXPERTS ONLY', logo: 'Experts Only logo', combo: 'Logo + Chicago shot inside' };
const TRANS = { none: 'Soft morph', gather: 'Gather', dissolve: 'Dissolve upward', vortex: 'Vortex', stream: 'Stream', supernova: 'Supernova burst' };
const LOOKS = {   // [mono, tint r, g, b, Color Vibrance boost]
  mono: { label: 'Black & white + accent', v: [1, 1, 1, 1, 0] }, colour: { label: 'Colour', v: [0, 1, 1, 1, 0] },
  warm: { label: 'Warm', v: [0, 1.08, 1, .88, 0] }, cool: { label: 'Cool', v: [0, .88, 1, 1.12, 0] }, vibrance: { label: 'Color Vibrance', v: [.6, 1, 1, 1, .9] } };
const SPEEDS = {   // how fast the "car" carrying the image drives: start → end mph within the phrase
  still: { label: 'Still · 0 mph', s: 0, e: 0 }, cruise: { label: 'Cruise · 25 mph', s: 25, e: 25 }, fast: { label: 'Fast · 55 mph', s: 55, e: 55 },
  overdrive: { label: 'Overdrive · 95 mph', s: 95, e: 95 }, accel: { label: 'Accelerate 25 → 105', s: 25, e: 105, ease: [.82, .04] }, brake: { label: 'Brake 95 → 15', s: 95, e: 15, ease: [.05, .8] } };
const CAMP = {   // camera moves: start / middle / end pose [elevation, distance, subject turn, fov, roll], orbit speed (rad/s)
  'drift': { s: [.22, 10.5, 0, 46, 0], m: [.16, 8.2, -.05, 45, 0], e: [.12, 6.2, -.15, 43, 0], az: .035, label: 'Drift in' },
  'push': { s: [.1, 5.2, -.2, 42, 0], m: [.07, 4.0, 0, 41, 0], e: [.04, 3.1, .22, 40, 0], az: .05, label: 'Push in' },
  'orbit-right': { s: [.06, 3.3, -.55, 40, 0], m: [.03, 3.0, 0, 40, .01], e: [.06, 2.9, .55, 40, 0], az: .075, label: 'Orbit right' },
  'orbit-left': { s: [.06, 3.3, .55, 40, 0], m: [.03, 3.0, 0, 40, -.01], e: [.06, 2.9, -.55, 40, 0], az: -.075, label: 'Orbit left' },
  'crane-down': { s: [.42, 3.6, .3, 42, 0], m: [.15, 3.1, 0, 41, 0], e: [-.04, 2.8, -.3, 40, 0], az: .05, label: 'Crane down' },
  'crane-up': { s: [-.14, 2.9, -.3, 40, 0], m: [.08, 3.2, 0, 41, 0], e: [.36, 3.6, .3, 42, 0], az: .05, label: 'Crane up' },
  'bullet-time': { s: [.06, 2.9, .1, 40, 0], m: [.14, 2.6, .4, 38, .03], e: [.14, 2.35, .62, 37, .05], az: .32, label: 'Bullet time' },
  'swing-out': { s: [.12, 2.4, .5, 37, .03], m: [.24, 4.6, .1, 46, -.05], e: [.06, 3.1, -.4, 41, 0], az: .11, label: 'Swing out' },
  'pull-out': { s: [.08, 3.0, .2, 41, 0], m: [.12, 4.3, 0, 42, 0], e: [.16, 5.6, -.3, 44, 0], az: .04, label: 'Pull out' },
  'float': { s: [.2, 4.4, .35, 39, 0], m: [.14, 4.1, 0, 39, 0], e: [.1, 3.9, -.35, 40, 0], az: .035, label: 'Float' },
  'fly-in': { s: [.04, 3.4, .1, 40, 0], m: [.03, 2.6, .06, 46, .04], e: [.06, 1.85, 0, 55, 0], az: .07, label: 'Fly in' },
};
/* rows: [on screen, transition in, camera, look, speed] */
const PRESETS = {
  wyhi: [['nebula', 'none', 'drift', 'mono', 'still'], ['title', 'gather', 'push', 'mono', 'cruise'], ['p1', 'gather', 'orbit-right', 'mono', 'cruise'], ['p1', 'none', 'bullet-time', 'mono', 'still'],
    ['p6', 'supernova', 'swing-out', 'vibrance', 'fast'], ['p5', 'vortex', 'crane-down', 'colour', 'overdrive'], ['v1', 'stream', 'orbit-left', 'colour', 'fast'], ['logo', 'gather', 'pull-out', 'vibrance', 'brake'],
    ['p7', 'dissolve', 'float', 'warm', 'still'], ['p3', 'gather', 'orbit-right', 'mono', 'cruise'], ['p9', 'gather', 'float', 'cool', 'cruise'], ['p8', 'vortex', 'orbit-left', 'colour', 'still'],
    ['p1', 'gather', 'fly-in', 'mono', 'accel'], ['combo', 'supernova', 'swing-out', 'vibrance', 'overdrive']],
  experts: [['nebula', 'none', 'drift', 'cool', 'still'], ['eo', 'gather', 'push', 'vibrance', 'cruise'], ['logo', 'gather', 'orbit-right', 'vibrance', 'cruise'], ['logo', 'none', 'bullet-time', 'vibrance', 'still'],
    ['p9', 'supernova', 'swing-out', 'colour', 'fast'], ['p8', 'vortex', 'crane-down', 'colour', 'overdrive'], ['v1', 'stream', 'orbit-left', 'cool', 'fast'], ['logo', 'gather', 'pull-out', 'vibrance', 'brake'],
    ['p7', 'dissolve', 'float', 'warm', 'still'], ['v3', 'gather', 'orbit-right', 'colour', 'cruise'], ['p5', 'gather', 'float', 'colour', 'cruise'], ['eo', 'vortex', 'orbit-left', 'vibrance', 'still'],
    ['logo', 'gather', 'fly-in', 'vibrance', 'accel'], ['combo', 'supernova', 'swing-out', 'vibrance', 'overdrive']],
};
const VARIANT = { wyhi: { title: 'Where your heart is', accent: [1, .07, .14], hex: '#ff2a3d' }, experts: { title: 'Experts Only', accent: [.62, 1, .2], hex: '#9dff3a' } };
const FX_DEF = {
  thr: 72, grip: 30, wind: 'left', drag: 2.2, life: 1.3, reach: 1, reform: .6,
  turb: .8, nscale: .7, oct: 2, evo: .35,
  shutter: 180, dof: 1, focus: 0, fog: .35, size: 1.3, solid: 100,
  spdcol: '#ff2a3d', spdamt: 80, spdlo: .4, spdhi: 3,
  vib: 30, cvcol: '#ff2a3d', cvblend: 0, hot: .6, bloom: 1,
  ease: 4, infl: 66,
};
const fxDefaults = v => Object.assign({}, FX_DEF, { spdcol: VARIANT[v].hex, cvcol: VARIANT[v].hex }, v === 'experts' ? { wind: 'vortex' } : {});
const presetEdit = v => ({ version: 2, fxv: 2, variant: v, rows: PRESETS[v].map(r => r.slice()), fx: fxDefaults(v) });
const FX_OLD = { thr: 70, grip: 35, wind: 'back', turb: 1, nscale: 1.1, oct: 3, evo: .4, size: 1 };   // first-pass defaults (before the flow retune)
function sanitizeEdit(e) {   // accepts v1 (4 columns) and v2 edits; unknown values fall back to the preset
  const v = e && VARIANT[e.variant] ? e.variant : 'wyhi', base = presetEdit(v);
  if (!e || !Array.isArray(e.rows) || e.rows.length !== PH.length) return base;
  const ok = (id, k) => k === 0 ? (id in SUBJ_BUILTIN || (typeof MEDIA !== 'undefined' && MEDIA.some(m => m.id === id))) : k === 1 ? id in TRANS : k === 2 ? id in CAMP : k === 3 ? id in LOOKS : id in SPEEDS;
  const rows = e.rows.map((r, i) => base.rows[i].map((d, k) => (Array.isArray(r) && typeof r[k] === 'string' && ok(r[k], k)) ? r[k] : d));
  const fx = Object.assign({}, base.fx); if (e.fx) for (const k in FX_DEF) if (k in e.fx && typeof e.fx[k] === typeof FX_DEF[k]) fx[k] = e.fx[k];
  if (e.fx && !e.fxv) for (const k in FX_OLD) if (e.fx[k] === FX_OLD[k]) fx[k] = base.fx[k];   // untouched first-pass values → retuned defaults; user tweaks stay
  return { version: 2, fxv: 2, variant: v, rows, fx };
}
let EDIT = presetEdit('wyhi');

/* ===== derived data, rebuilt whenever the edit changes ===== */
let CAM = [], TR = [], LOOKT = () => LOOKS.mono.v, SPEEDT = () => 0, APERT = () => .006, BGT = () => .2, DET = null, RIG = null;
function rebuild() {
  const R = EDIT.rows, pose = k => CAMP[R[k][2]] || CAMP.float;
  /* camera: cubic Hermite through phrase keys, never a jump */
  const pts = []; let az = -0.9, tLast = 0;
  const azTo = (t, k) => { az += pose(k).az * (t - tLast); tLast = t; return az; };
  const key = (t, v, k) => pts.push([t, azTo(t, k), v[0], v[1], .08, v[4], v[3], v[2]]);
  key(0, pose(0).s, 0);
  for (let k = 0; k < R.length; k++) {
    const t0 = phStart(k), t1 = phEnd(k);
    key((t0 + t1) / 2, pose(k).m, k);
    if (k < R.length - 1) { const a = pose(k).e, b = pose(k + 1).s; key(t1, a.map((x, i) => (x + b[i]) / 2), k); } else key(t1, pose(k).e, k);
  }
  CAM = pts;
  /* transitions: never overlap, never longer than the room before the next one */
  const TD = { none: 2 * BAR, gather: 1.6 * BAR, dissolve: 2 * BAR, vortex: BAR, stream: 1.5 * BAR, supernova: 1.3 * BAR };
  const raw = [];
  if (R[0][1] !== 'none' && R[0][0] !== 'nebula') raw.push({ k: 0, a: 'nebula', b: R[0][0], kind: R[0][1] });
  for (let k = 1; k < R.length; k++) {
    const from = R[k - 1][0], to = R[k][0], kind = R[k][1];
    if (from === to && kind === 'none') continue;
    raw.push({ k, a: from, b: to, kind });
  }
  TR = raw.map(r => { const tb = r.k === 0 ? 1.2 : phStart(r.k), pre = r.kind === 'supernova' ? 2 * BEAT : (r.kind === 'vortex' ? BEAT : 0);
    return { t0: tb - pre, tb, t1: tb + TD[r.kind], a: r.a, b: r.b, kind: r.kind }; });
  for (let i = 0; i < TR.length - 1; i++) TR[i].t1 = Math.min(TR[i].t1, TR[i + 1].t0 - .02);
  /* eased per-phrase state */
  LOOKT = phraseTrack(k => LOOKS[R[k][3]].v, k => LOOKS[R[k][3]].v);
  SPEEDT = phraseTrack(k => SPEEDS[R[k][4]].s, k => SPEEDS[R[k][4]].e, k => SPEEDS[R[k][4]].ease);
  const gap = k => PH[k][2] === 'Gap', brk = k => /Breakdown/.test(PH[k][2]);
  APERT = phraseTrack(k => gap(k) ? .006 : brk(k) ? .012 : .006, k => gap(k) ? .024 : brk(k) ? .012 : .006);
  BGT = phraseTrack(k => /Drop|Build/.test(PH[k][2]) ? .28 : .2, k => /Drop|Build/.test(PH[k][2]) ? .28 : .2);
  RIG = buildRig(); DET = buildDetach();
}
function camAt(t) {   // → [az, el, dist, ty, roll, fov, rel]
  const K = CAM, n = K.length; if (t <= K[0][0]) return K[0].slice(1);
  let i = 0; while (i < n - 2 && t >= K[i + 1][0]) i++;
  const k0 = K[i], k1 = K[i + 1], km = K[Math.max(0, i - 1)], kp = K[Math.min(n - 1, i + 2)], h = k1[0] - k0[0], s = clamp((t - k0[0]) / h, 0, 1), s2 = s * s, s3 = s2 * s;
  const out = [];
  for (let c = 1; c < 8; c++) {
    const m0 = i === 0 ? (k1[c] - k0[c]) / h : (k1[c] - km[c]) / (k1[0] - km[0]), m1 = i + 1 === n - 1 ? (k1[c] - k0[c]) / h : (kp[c] - k0[c]) / (kp[0] - k0[0]);
    out.push((2 * s3 - 3 * s2 + 1) * k0[c] + (s3 - 2 * s2 + s) * h * m0 + (-2 * s3 + 3 * s2) * k1[c] + (s3 - s2) * h * m1);
  }
  out[2] = Math.max(1.4, out[2]); return out;
}
/* a smooth ramp inside one phrase that eases back to 0 after it ends (no snap at the boundary) */
function phraseRamp(k, t, f) { if (k < 0) return 0; const s = phStart(k), e = phEnd(k); if (t < s) return 0; if (t <= e) return f((t - s) / (e - s)); return f(1) * Math.exp(-(t - e) / (1.2 * BEAT)); }
const K_GAP = phNamed(/^Gap/), K_BUILD = phNamed(/^Build/);
function stateAt(t) {
  const k = phIdx(t), R = EDIT.rows;
  const S = { a: R[k][0], b: R[k][0], mix: 0, stagger: .45, burst: 0, turb: .02, swirl: 0, lift: 0, collapse: 0, glow: 0, shut: 1, ring: 0, ringR: 0, flash: 0, w: worldTime(t) };
  const r = TR.find(r => t >= r.t0 && t < r.t1) || null;
  if (!r && TR.length && TR[0].a === 'nebula' && R[0][0] !== 'nebula' && t < TR[0].t0) S.a = S.b = 'nebula';   // before the intro reveal
  if (r) {
    S.a = r.a; S.b = r.b;
    const s = clamp((t - r.tb) / (r.t1 - r.tb), 0, 1), bell = Math.sin(Math.PI * s);
    if (r.kind === 'none') { S.mix = smooth(s); S.stagger = .7; S.turb += .18 * bell; S.glow = .12 * bell; }
    if (r.kind === 'gather') { S.mix = s; S.stagger = .55; S.turb += .5 * bell; S.swirl = .6 * bell; S.glow = .35 * bell; }
    if (r.kind === 'dissolve') { S.mix = smooth((s - .35) / .6); S.stagger = .6; S.lift = 1.2 * bell; S.turb += .35 * bell; S.glow = .3 * bell; }
    if (r.kind === 'vortex') { S.mix = s; S.swirl = 3.2 * bell; S.turb += .3 * bell; S.glow = .6 * bell; S.shut = 1 + .5 * bell; if (t < r.tb) { const p = (t - r.t0) / (r.tb - r.t0); S.swirl = .6 * p * p; } }
    if (r.kind === 'stream') { S.mix = s; S.stagger = .6; S.turb += .9 * bell; S.lift = .25 * bell; S.swirl = .5 * bell; S.glow = .5 * bell; S.shut = 1 + .4 * bell; }
    if (r.kind === 'supernova') {
      if (t < r.tb) { const p = (t - r.t0) / (r.tb - r.t0); S.collapse = .45 * p * p; S.swirl = 1.5 * p * p; S.glow = .55 * p * p; S.turb += .1 * p; }
      else {
        const dt = t - r.tb, env = s < .08 ? easeOut(s / .08) : 1 - easeIO((s - .08) / .92);
        S.collapse = .45 * (1 - smooth(s / .05)); S.burst = 1.3 * env; S.mix = clamp((s - .15) / .6, 0, 1); S.stagger = .35;
        S.turb += .6 * bell; S.swirl = .4 * bell; S.glow = 1.2 * env + .3 * bell; S.shut = 1 + .6 * env;
        S.ring = Math.exp(-dt * 1.6) * (1 - smooth(dt / (3 * BEAT))); S.ringR = .25 + 4.2 * easeOut(dt / (2 * BEAT)); S.flash = Math.exp(-dt * 5.5);
      }
    }
  }
  // the build is carried by speed now (particles tearing off as it accelerates); keep only a gentle twist and glow
  S.swirl += phraseRamp(K_BUILD, t, p => .6 * p * p * p); S.turb += phraseRamp(K_BUILD, t, p => .2 * p * p); S.glow += phraseRamp(K_BUILD, t, p => .3 * p * p * p); S.shut += phraseRamp(K_BUILD, t, p => .6 * p * p);
  S.turb += phraseRamp(K_GAP, t, g => .12 * g * g); S.lift += phraseRamp(K_GAP, t, g => .06 * g * g);
  const L = LOOKT(t); S.mono = L[0]; S.tint = [L[1], L[2], L[3]]; S.cv = L[4];
  S.speed = Math.max(0, SPEEDT(t)); S.aper = APERT(t); S.bg = BGT(t);
  return S;
}

/* ===== speed → "fall off" table =====
   For 128 speed levels h (0..HMAX mph) and every 1/60 s: when did the car last go faster than h (up),
   and when does it drop back under h (down). Gaps shorter than one particle life are merged so a
   particle never snaps back mid-flight. Times are stored in world time (slow motion aware). */
const MPH = .035;   // scene units per second per mph (subtle: 25 mph drifts, 95 mph streams)
function buildDetach() {
  const N = Math.ceil(DUR * 60) + 2, L = 128, HMAX = 170, S = new Float32Array(N), data = new Float32Array(N * L * 2).fill(-1);
  for (let n = 0; n < N; n++) S[n] = Math.max(0, SPEEDT(n / 60));
  const gap = EDIT.fx.life * 1.4 + EDIT.fx.reform;
  for (let l = 0; l < L; l++) {
    const h = l / (L - 1) * HMAX, iv = []; let inside = S[0] > h, up = 0;
    for (let n = 1; n < N; n++) {
      const a = S[n - 1], b = S[n];
      if (!inside && b > h) { up = (n - 1 + (h - a) / (b - a)) / 60; inside = true; }
      else if (inside && b <= h) { iv.push([up, (n - 1 + (a - h) / (a - b)) / 60]); inside = false; }
    }
    if (inside) iv.push([up, DUR + 30]);
    const mg = []; for (const v of iv) { if (mg.length && v[0] - mg[mg.length - 1][1] < gap) mg[mg.length - 1][1] = v[1]; else mg.push(v.slice()); }
    let j = -1;
    for (let n = 0; n < N; n++) {
      const tn = n / 60; while (j + 1 < mg.length && mg[j + 1][0] <= tn + 1e-6) j++;
      if (j >= 0) { const o = 2 * (l * N + n); data[o] = worldTime(mg[j][0]); data[o + 1] = worldTime(mg[j][1]); }
    }
  }
  return { N, L, HMAX, data, stamp: Math.random() };
}
/* rig travel through the world (moves the star field so speed reads as flight) */
const RIG_DIR = { back: [0, 0, 1], left: [1, 0, 0], right: [-1, 0, 0], up: [0, -1, 0], vortex: [0, 0, .35] };
function buildRig() {
  const N = Math.ceil(DUR * 60) + 2, R = new Float32Array(N * 3), d = RIG_DIR[EDIT.fx.wind] || RIG_DIR.back; let x = 0, y = 0, z = 0;
  for (let n = 0; n < N; n++) {
    R[3 * n] = x; R[3 * n + 1] = y; R[3 * n + 2] = z;
    const t = n / 60, c = camAt(t), yaw = c[0] - c[6], cy = Math.cos(yaw), sy = Math.sin(yaw), sp = Math.max(0, SPEEDT(t)) * MPH * 1.1 * (worldTime(t + 1 / 60) - worldTime(t));
    x += (cy * d[0] + sy * d[2]) * sp; y += d[1] * sp; z += (-sy * d[0] + cy * d[2]) * sp;
  }
  return R;
}
function rigAt(t) { const f = clamp(t * 60, 0, RIG.length / 3 - 1.001), n = Math.floor(f), u = f - n, R = RIG; return [lerp(R[3 * n], R[3 * n + 3], u), lerp(R[3 * n + 1], R[3 * n + 4], u), lerp(R[3 * n + 2], R[3 * n + 5], u)]; }
const hexLin = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(c => Math.pow(c / 255, 2.2)); };
