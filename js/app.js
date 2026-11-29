'use strict';
/* =====================================================================================
   Studio UI: phrase table, motion settings, timeline, preview loop, MP4 renderer.
   ===================================================================================== */
const $ = id => document.getElementById(id);
const view = $('view'), aud = $('aud');
let E = null, ready = false, playing = false, curT = 30, quality = 1, rendering = false, needDraw = true, lastFps = 0;
const status = s => { $('status').textContent = s; };
const showErr = e => { const m = e && (e.stack || e.message) || String(e); $('err').textContent = 'Studio error: ' + m; console.error(e); };
window.addEventListener('error', e => showErr(e.error || e.message));
window.addEventListener('unhandledrejection', e => showErr(e.reason));

/* ---------- edits: one per variant, kept in this browser; undo with Ctrl+Z ---------- */
const LS = v => 'wyhi-studio2-' + v;
function loadStored(v) { try { const e = JSON.parse(localStorage.getItem(LS(v)) || 'null'); return e ? sanitizeEdit(e) : presetEdit(v); } catch (e) { return presetEdit(v); } }
function store() { localStorage.setItem(LS(EDIT.variant), JSON.stringify(EDIT)); localStorage.setItem('wyhi-studio2-variant', EDIT.variant); }
const UNDO = [];
const snapshot = () => { UNDO.push(JSON.stringify(EDIT)); if (UNDO.length > 80) UNDO.shift(); };
async function undo() { const s = UNDO.pop(); if (!s) { status('Nothing to undo.'); return; } const v = EDIT.variant; EDIT = sanitizeEdit(JSON.parse(s)); if (EDIT.variant !== v) dropAccentTargets(); renderAll(); await applyEdit(); status('Undone.'); }

/* ---------- particle targets ---------- */
const TG = {}, TGP = {};
const labelOf = id => SUBJ_BUILTIN[id] || (MEDIA.find(m => m.id === id) || { label: id }).label;
function ensureTarget(id) {
  if (TG[id]) return Promise.resolve(TG[id]);
  if (!TGP[id]) TGP[id] = buildTarget(id).then(T => { TG[id] = E.upload(T); delete TGP[id]; return TG[id]; }).catch(e => { delete TGP[id]; throw e; });
  return TGP[id];
}
async function ensureTargets() {
  const ids = [...new Set(['nebula', ...EDIT.rows.map(r => r[0])])].filter(id => !TG[id]);
  for (const id of ids) { status(`Building “${labelOf(id)}”…`); await ensureTarget(id); }
  if (ids.length) status('Ready.');
}
function dropAccentTargets() { for (const k of ['logo', 'title', 'js', 'eo', 'combo']) if (TG[k]) { E.free(TG[k]); delete TG[k]; } }
async function applyEdit() { store(); rebuild(); E.setDetach(DET); drawTimeline(); needDraw = true; await ensureTargets(); needDraw = true; }

/* ---------- one frame: evaluate particles at (sub+1) instants across the shutter, draw a streak per segment ---------- */
function coreUV(c) { const v = c.VP, x = 0, y = .1, z = .12, cx = v[0] * x + v[4] * y + v[8] * z + v[12], cy = v[1] * x + v[5] * y + v[9] * z + v[13], cw = v[3] * x + v[7] * y + v[11] * z + v[15]; return cw > .05 ? [.5 + .5 * cx / cw, .5 + .5 * cy / cw] : [.5, .55]; }
function drawFrame(t, { sub = 1, count = NMAX / 4, fps = 60 } = {}) {
  const [W, H] = E.size, S0 = stateAt(t), dt = EDIT.fx.shutter / 360 / fps * S0.shut / sub;
  E.clear();
  let prev = null, slot = 0;
  for (let j = 0; j <= sub; j++) {
    const tt = t - j * dt, S = j === 0 ? S0 : stateAt(tt), A = TG[S.a], B = TG[S.b];
    if (!A || !B) break;
    const cm = camMats(tt, W, H);
    E.evalAt(slot, S, A, B, count, tt);
    if (prev) E.drawSeg(prev.slot, slot, prev.cm, cm, prev.S, count, 1 / sub, dt);
    if (dt <= 0) { E.drawSeg(slot, slot, cm, cm, S, count, 1, 0); break; }
    prev = { slot, cm, S }; slot ^= 1;
  }
  E.finish(t, smooth(t / 1.2) * (1 - smooth((t - (DUR - 1.5)) / 1.5)), S0.flash, coreUV(camMats(t, W, H)), S0);
}

/* ---------- videos ---------- */
function previewVideos(t) {
  const S = stateAt(t), on = new Set([S.a, S.b]);
  for (const id in TG) {
    const g = TG[id]; if (!g.video) continue; const el = g.video.el;
    if (!on.has(id)) { if (!el.paused) el.pause(); continue; }
    const vt = videoTime(id, t);
    if (playing) {
      const r = (videoTime(id, t + .1) - vt) / .1;
      if (r > .05) { el.playbackRate = clamp(r, .25, 4); if (el.paused) el.play().catch(() => {}); if (Math.abs(el.currentTime - vt) > .3 && !el.seeking) el.currentTime = vt; }
      else { if (!el.paused) el.pause(); if (!el.seeking) el.currentTime = vt; }
    } else { if (!el.paused) el.pause(); if (Math.abs(el.currentTime - vt) > .02 && !el.seeking) el.currentTime = vt; }
    E.updateVideo(g);
  }
}
async function seekVideos(t) {   // offline render: every visible video on its exact frame
  const S = stateAt(t);
  for (const id of new Set([S.a, S.b])) {
    const g = TG[id]; if (!g || !g.video) continue; const el = g.video.el, vt = videoTime(id, t);
    if (Math.abs(el.currentTime - vt) > 1 / 240 || el.readyState < 2) await new Promise(res => { const done = () => res(); el.addEventListener('seeked', done, { once: true }); el.currentTime = vt; setTimeout(done, 4000); });
    E.updateVideo(g);
  }
}

/* ---------- phrase table ---------- */
const opts = (O, sel) => Object.entries(O).map(([k, v]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${typeof v === 'string' ? v : v.label}</option>`).join('');
function subjOptions(sel) {
  const b = Object.entries(SUBJ_BUILTIN).map(([k, v]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${v}</option>`).join('');
  const ph = MEDIA.filter(m => m.type === 'photo').map(m => `<option value="${m.id}"${m.id === sel ? ' selected' : ''}>${m.id} · ${m.label}</option>`).join('');
  const vi = MEDIA.filter(m => m.type === 'video').map(m => `<option value="${m.id}"${m.id === sel ? ' selected' : ''}>${m.id} · ${m.label}</option>`).join('');
  return `<optgroup label="Particles">${b}</optgroup><optgroup label="Photos">${ph}</optgroup><optgroup label="Videos">${vi}</optgroup>`;
}
function renderRows() {
  $('rows').innerHTML = PH.map((p, k) => { const r = EDIT.rows[k];
    const tr = k === 0 ? `<select data-c="1" title="Intro: anything but Soft morph reveals the first subject out of dust">${opts(TRANS, r[1])}</select>` : `<select data-c="1">${opts(TRANS, r[1])}</select>`;
    return `<tr data-k="${k}"><td class="t">${fmt(phStart(k))}</td><td class="n">${p[2]}</td><td><select data-c="0">${subjOptions(r[0])}</select></td><td>${tr}</td><td><select data-c="2">${opts(CAMP, r[2])}</select></td><td><select data-c="4">${opts(SPEEDS, r[4])}</select></td><td><select data-c="3">${opts(LOOKS, r[3])}</select></td></tr>`; }).join('');
  const po = PH.map((p, k) => `<option value="${k}">${p[2]} · ${fmt(phStart(k))}</option>`).join(''), f = $('rFrom'), to = $('rTo'), fv = f.value, tv = to.value;
  f.innerHTML = po; to.innerHTML = po; f.value = fv !== '' ? fv : 2; to.value = tv !== '' ? tv : 5;
}
$('rows').addEventListener('change', async e => {
  const s = e.target; if (!s.dataset || s.dataset.c === undefined) return; const k = +s.closest('tr').dataset.k;
  snapshot(); EDIT.rows[k][+s.dataset.c] = s.value; await applyEdit();
});
$('rows').addEventListener('click', e => { const tr = e.target.closest('tr'); if (tr && e.target.tagName !== 'SELECT' && e.target.tagName !== 'OPTION') { curT = phStart(+tr.dataset.k) + .01; if (playing) aud.currentTime = curT; needDraw = true; } });

/* ---------- motion settings ---------- */
const FX_UI = [
  ['Speed · when particles fall off', 'The image rides a car. Below the fall-off speed every particle holds on; above it they tear off, ride the slipstream and the fractal flow, and stream continuously while the speed stays up.', [
    ['thr', 'Fall-off speed', 20, 140, 1, 'mph'], ['grip', 'Grip variance', 0, 100, 1, '%'],
    ['wind', 'Slipstream', { back: 'Back · into depth', left: 'Left', right: 'Right', up: 'Up · rising', vortex: 'Vortex · twist' }],
    ['drag', 'Air drag', .3, 6, .1, ''], ['life', 'Particle life', .3, 3, .05, 's'], ['reach', 'Travel', .2, 3, .05, '×'], ['reform', 'Re-form time', .1, 2, .05, 's']]],
  ['Fractal flow', 'Curl noise built from fractal (fBm) simplex noise: swirling, divergence-free, so particles flow instead of clumping.', [
    ['turb', 'Turbulence', 0, 3, .05, ''], ['nscale', 'Noise scale', .2, 4, .05, ''], ['oct', 'Complexity', 1, 4, 1, 'oct'], ['evo', 'Evolution', 0, 2, .05, '']]],
  ['Motion blur · depth', 'Every particle is drawn as a streak from where it was to where it is (camera move included). Depth of field widens out-of-focus particles. Solid subjects: particles behind the image\'s front surface fade out, so the subject hides what is behind it (no ghosting); 0% = the old fully additive look.', [
    ['shutter', 'Shutter angle', 0, 720, 5, '°'], ['dof', 'Depth of field', 0, 3, .05, ''], ['focus', 'Focus offset', -1.5, 1.5, .05, ''], ['fog', 'Depth fade', 0, 1, .05, ''], ['size', 'Particle size', .4, 2.5, .05, '×'],
    ['solid', 'Solid subjects', 0, 100, 5, '%']]],
  ['Colour by speed', 'Slow particles keep the photo colour; fast ones take the speed colour, the fastest burn white-hot.', [
    ['spdcol', 'Speed colour', 'color'], ['spdamt', 'Amount', 0, 100, 1, '%'], ['spdlo', 'Starts at', 0, 4, .05, 'u/s'], ['spdhi', 'Full at', .2, 10, .05, 'u/s']]],
  ['Color Vibrance', 'Colourise by luminance with highlights burning to white, plus vibrance (boosts muted colours most). The “Color Vibrance” look pushes Blend up for that phrase.', [
    ['vib', 'Vibrance', -100, 100, 1, ''], ['cvcol', 'Colorize', 'color'], ['cvblend', 'Blend (all looks)', 0, 100, 1, '%'], ['hot', 'Hot highlights', 0, 1, .05, ''], ['bloom', 'Glow', 0, 2, .05, '']]],
  ['Easing · state changes', 'Look, speed, depth of field and background changes glide on eased keys around each downbeat (like After Effects Easy Ease). 0 beats = hard switch.', [
    ['ease', 'Change length', 0, 16, 1, 'beats'], ['infl', 'Ease influence', 0, 100, 1, '%']]],
];
const REBUILD_KEYS = new Set(['ease', 'infl', 'life', 'reform', 'wind']);
const fmtV = (v, unit) => (typeof v === 'number' ? (Math.abs(v) >= 10 || Number.isInteger(v) ? Math.round(v) : v.toFixed(2)) : v) + (unit ? ' ' + unit : '');
function renderFx() {
  $('fx').innerHTML = FX_UI.map(([title, help, items]) => `<details class="grp" open><summary>${title}</summary><p class="help">${help}</p>${items.map(([k, label, a, b, step, unit]) => {
    const v = EDIT.fx[k];
    if (a === 'color') return `<label class="fxr" data-k="${k}"><span title="Double-click to reset">${label}</span><input type="color" data-k="${k}" value="${v}"><b>${v}</b></label>`;
    if (typeof a === 'object') return `<label class="fxr" data-k="${k}"><span title="Double-click to reset">${label}</span><select data-k="${k}">${opts(a, v)}</select><b></b></label>`;
    return `<label class="fxr" data-k="${k}"><span title="Double-click to reset">${label}</span><input type="range" data-k="${k}" min="${a}" max="${b}" step="${step}" value="${v}"><b>${fmtV(v, unit)}</b></label>`;
  }).join('')}</details>`).join('');
}
let fxTimer = 0, fxSnap = false;
function setFx(k, v) {
  if (!fxSnap) { snapshot(); fxSnap = true; }
  EDIT.fx[k] = v; const row = document.querySelector(`.fxr[data-k="${k}"] b`), item = FX_UI.flatMap(g => g[2]).find(x => x[0] === k);
  if (row && item) row.textContent = typeof item[2] === 'number' ? fmtV(v, item[5]) : (item[2] === 'color' ? v : '');
  store(); needDraw = true;
  if (REBUILD_KEYS.has(k)) { clearTimeout(fxTimer); fxTimer = setTimeout(() => { rebuild(); E.setDetach(DET); drawTimeline(); needDraw = true; }, 120); } else drawTimeline();
}
$('fx').addEventListener('input', e => { const k = e.target.dataset.k; if (!k) return; const d = FX_DEF[k]; setFx(k, typeof d === 'number' ? +e.target.value : e.target.value); });
$('fx').addEventListener('change', () => { fxSnap = false; });
$('fx').addEventListener('dblclick', e => { const r = e.target.closest('.fxr'); if (!r || e.target.tagName === 'INPUT') return; const k = r.dataset.k, d = fxDefaults(EDIT.variant)[k]; fxSnap = false; setFx(k, d); fxSnap = false; const inp = r.querySelector('[data-k]'); if (inp) inp.value = d; });

/* ---------- timeline: phrases, look strip, speed curve against the fall-off line, transitions ---------- */
const LOOKCOL = { mono: '#d8d6d0', colour: '#c9925a', warm: '#e0a050', cool: '#6aa7d8', vibrance: null };
function drawTimeline() {
  const c = $('tl'), x = c.getContext('2d'), W = c.width, Hh = c.height, X = t => t / DUR * W; x.clearRect(0, 0, W, Hh);
  const top = 8, bh = 64, sy0 = 150, sy1 = 82, mphY = v => sy0 - (sy0 - sy1) * clamp(v / 110, 0, 1.05);
  PH.forEach((p, k) => {
    const t0 = phStart(k), t1 = Math.min(DUR, phEnd(k)); x.fillStyle = /Drop/.test(p[2]) ? '#4a1620' : /Gap/.test(p[2]) ? '#d8d6d0' : /Build/.test(p[2]) ? '#4a2a12' : (k % 2 ? '#17171c' : '#1e1e25');
    x.fillRect(X(t0) + 1, top, X(t1) - X(t0) - 2, bh);
    if (X(t1) - X(t0) > 34) { x.fillStyle = /Gap/.test(p[2]) ? '#000' : '#cfccc5'; x.font = '600 14px Consolas'; x.fillText(EDIT.rows[k][0], X(t0) + 5, top + 22); x.fillStyle = /Gap/.test(p[2]) ? '#333' : '#77746e'; x.font = '12px Consolas'; x.fillText(p[2].replace('Breakdown', 'Brk').replace('Drop 1 · ', 'D1·'), X(t0) + 5, top + 40); }
  });
  for (let px = 0; px < W; px += 2) { const t = px / W * DUR, L = LOOKT(t); const v = VARIANT[EDIT.variant].accent, m = L[0], cv = L[4];
    const r = lerp(lerp(.75, 1, 1 - m) * L[1], v[0], cv), g = lerp(lerp(.75, .6, 1 - m) * L[2], v[1], cv), b = lerp(lerp(.75, .45, 1 - m) * L[3], v[2], cv);
    x.fillStyle = `rgb(${255 * clamp(r, 0, 1) | 0},${255 * clamp(g, 0, 1) | 0},${255 * clamp(b, 0, 1) | 0})`; x.fillRect(px, top + bh - 7, 2, 5); }
  x.fillStyle = '#0d0d10'; x.fillRect(0, sy1 - 4, W, sy0 - sy1 + 8);
  x.strokeStyle = '#ff2a3d55'; x.setLineDash([6, 5]); x.beginPath(); x.moveTo(0, mphY(EDIT.fx.thr)); x.lineTo(W, mphY(EDIT.fx.thr)); x.stroke(); x.setLineDash([]);
  x.fillStyle = '#ff6a76'; x.font = '11px Consolas'; x.fillText(`fall-off ${EDIT.fx.thr} mph`, 6, mphY(EDIT.fx.thr) - 4);
  x.strokeStyle = '#ebe9e4'; x.lineWidth = 2; x.beginPath(); for (let px = 0; px <= W; px += 2) { const v = SPEEDT(px / W * DUR); px ? x.lineTo(px, mphY(v)) : x.moveTo(px, mphY(v)); } x.stroke(); x.lineWidth = 1;
  x.fillStyle = '#ffffffaa'; TR.forEach(r => { const px = X(r.tb); x.beginPath(); x.moveTo(px, top + bh + 2); x.lineTo(px + 5, top + bh + 8); x.lineTo(px, top + bh + 14); x.lineTo(px - 5, top + bh + 8); x.fill(); });
  x.fillStyle = '#ff2a3d'; x.fillRect(X(curT) - 1.5, 0, 3, Hh - 18);
  x.fillStyle = '#8d8a84'; x.font = '600 12px Consolas'; for (let s = 0; s <= 180; s += 30) x.fillText(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, X(s) + 3, Hh - 4);
}
/* scrubbing: dragging the timeline pauses playback and resumes on release; dragging across the preview skims (8 s per width); a click on the preview plays/pauses */
(() => {
  const c = $('tl'); let drag = false, wasPlaying = false;
  const at = e => { const r = c.getBoundingClientRect(); curT = clamp((e.clientX - r.left) / r.width * DUR, 0, DUR - .01); needDraw = true; };
  c.addEventListener('pointerdown', e => { drag = true; wasPlaying = playing; if (playing) togglePlay(false); c.setPointerCapture(e.pointerId); at(e); });
  c.addEventListener('pointermove', e => { if (drag) at(e); });
  const end = () => { if (!drag) return; drag = false; if (wasPlaying) togglePlay(true); };
  c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
  let down = null, moved = false, was = false;
  view.addEventListener('pointerdown', e => { down = { x: e.clientX, t: curT }; moved = false; was = playing; view.setPointerCapture(e.pointerId); });
  view.addEventListener('pointermove', e => {
    if (!down) return; const dx = e.clientX - down.x;
    if (!moved && Math.abs(dx) > 4) { moved = true; if (playing) togglePlay(false); }
    if (moved) { curT = clamp(down.t + dx / view.getBoundingClientRect().width * 8, 0, DUR - .01); needDraw = true; }
  });
  view.addEventListener('pointerup', () => { if (!down) return; if (!moved) togglePlay(); else if (was) togglePlay(true); down = null; });
})();

/* ---------- transport ---------- */
let fpsN = 0, fpsT = performance.now();
function frame() {
  if (playing) { curT = aud.currentTime; if (aud.ended) togglePlay(false); }
  if (ready && !rendering && (playing || needDraw)) {
    needDraw = false; previewVideos(curT); drawFrame(curT, { count: NMAX / 4 * quality, sub: 1, fps: 60 });
    fpsN++; const now = performance.now(); if (now - fpsT > 1000) { lastFps = fpsN * 1000 / (now - fpsT); fpsN = 0; fpsT = now; $('fps').textContent = playing ? `${lastFps.toFixed(0)} fps` : ''; }
    $('tc').textContent = fmt(curT); const k = phIdx(curT); $('sec').textContent = PH[k][2];
    document.querySelectorAll('#rows tr').forEach((tr, i) => tr.classList.toggle('cur', i === k)); drawTimeline();
    const S = stateAt(curT); $('mph').textContent = `${S.speed.toFixed(0)} mph`; $('mph').classList.toggle('hot', S.speed > EDIT.fx.thr * (1 - EDIT.fx.grip / 100));
  }
  requestAnimationFrame(frame);
}
function togglePlay(on = !playing) {
  playing = on; const b = $('play');
  if (playing) { aud.currentTime = curT; aud.play().catch(() => { playing = false; b.textContent = '▶ Play'; b.classList.remove('on'); }); }
  else { aud.pause(); for (const id in TG) if (TG[id].video) TG[id].video.el.pause(); needDraw = true; $('fps').textContent = ''; }
  b.textContent = playing ? '❚❚ Pause' : '▶ Play'; b.classList.toggle('on', playing);
}
$('play').onclick = () => togglePlay();
$('q').onchange = e => { quality = +e.target.value; needDraw = true; };
document.addEventListener('keydown', e => {
  const tag = e.target.tagName; if (tag === 'INPUT' && e.target.type !== 'range' || tag === 'TEXTAREA') return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
  if (tag === 'SELECT') return;
  if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
  else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') { e.preventDefault(); curT = clamp(curT + (e.code === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? BAR : BEAT), 0, DUR - .01); if (playing) aud.currentTime = curT; needDraw = true; }
  else if (e.code === 'Home') { curT = 0; if (playing) aud.currentTime = 0; needDraw = true; }
});

/* ---------- variant, presets, save / load ---------- */
function renderAll() { renderRows(); renderFx(); $('variant').value = EDIT.variant; $('title').textContent = VARIANT[EDIT.variant].title; document.documentElement.style.setProperty('--accent', VARIANT[EDIT.variant].hex); drawTimeline(); }
$('variant').onchange = async e => { store(); EDIT = loadStored(e.target.value); dropAccentTargets(); renderAll(); await applyEdit(); status(`Switched to ${VARIANT[EDIT.variant].title}. Each variant keeps its own edit.`); };
$('reset').onclick = async () => { snapshot(); EDIT = presetEdit(EDIT.variant); dropAccentTargets(); renderAll(); await applyEdit(); status('Preset loaded. Ctrl+Z brings your previous edit back.'); };
$('undo').onclick = () => undo();
$('resetFx').onclick = async () => { snapshot(); EDIT.fx = fxDefaults(EDIT.variant); renderFx(); await applyEdit(); status('Motion settings reset to the defaults. Your phrase table is unchanged; Ctrl+Z undoes this.'); };
$('save').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(EDIT, null, 1)], { type: 'application/json' })); a.download = `edit-${EDIT.variant}.json`; document.body.appendChild(a); a.click(); a.remove(); status(`Saved edit-${EDIT.variant}.json to your downloads.`); };
$('loadBtn').onclick = () => $('loadFile').click();
$('loadFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { const raw = JSON.parse(await f.text()); snapshot(); const v = EDIT.variant; EDIT = sanitizeEdit(raw); if (EDIT.variant !== v) dropAccentTargets(); renderAll(); await applyEdit(); status(`Loaded ${f.name}.`); }
  catch (err) { status('Could not read that file: ' + err.message); }
};

/* ---------- render to MP4 ---------- */
window.renderRange = async function (t0, t1, { fps = 30, sub = 1, w = 540, h = 960, count = NMAX / 2, name = 'render' } = {}) {
  if (rendering) return window.__render;
  togglePlay(false); rendering = true; const total = Math.round((t1 - t0) * fps), was = E.size, bar = document.querySelector('#prog i'), started = performance.now();
  window.__render = { done: 0, total, status: 'running' }; E.setSize(w, h); document.body.classList.add('rendering');
  try {
    await fetch('/clear', { method: 'POST' });
    for (let f = 0; f < total; f++) {
      if (window.__render.stop) throw new Error('stopped');
      const t = t0 + f / fps; await seekVideos(t); drawFrame(t, { sub, count, fps });
      // toDataURL encodes synchronously; toBlob can stall for seconds when the window is in the background
      const blob = await (await fetch(view.toDataURL('image/jpeg', .94))).blob(); let res = null;
      for (let n = 0; n < 5 && !(res && res.status === 201); n++) { try { res = await fetch(`/frames/${String(f).padStart(5, '0')}.jpg`, { method: 'PUT', body: blob }); } catch (e) { await new Promise(r => setTimeout(r, 300 * (n + 1))); } }
      if (!res || res.status !== 201) throw new Error('frame upload failed — is the studio window (Start studio.cmd) still open?');
      window.__render.done = f + 1; bar.style.width = (100 * (f + 1) / total).toFixed(1) + '%';
      const el = (performance.now() - started) / 1000; status(`Rendering ${f + 1}/${total} frames · ${Math.round(el)} s elapsed · ~${Math.round(el / (f + 1) * (total - f - 1))} s left`);
    }
    status('Encoding MP4…');
    const r = await fetch('/encode', { method: 'POST', body: JSON.stringify({ t0, t1, fps, name }) }).then(r => r.json());
    if (r.error) throw new Error(r.error);
    window.__render.status = 'done'; window.__render.file = r.path; status(`Done in ${Math.round((performance.now() - started) / 1000)} s → ${r.path}`);
  } catch (e) { window.__render.status = 'error: ' + e.message; status('Render stopped: ' + e.message); }
  E.setSize(was[0], was[1]); rendering = false; document.body.classList.remove('rendering'); needDraw = true; return window.__render;
};
const RQ = { draft: { fps: 30, sub: 1, w: 540, h: 960, count: NMAX / 2 }, final: { fps: 60, sub: 3, w: 1080, h: 1920, count: NMAX } };
function renderEstimate() {
  const a = +$('rFrom').value, b = Math.max(a, +$('rTo').value), q = $('rQ').value, secs = Math.min(DUR, phEnd(b)) - Math.max(0, phStart(a));
  $('rEst').textContent = `${fmt(secs)} of video · ${Math.round(secs * RQ[q].fps)} frames`;
}
['rFrom', 'rTo', 'rQ'].forEach(id => $(id).addEventListener('change', renderEstimate));
$('render').onclick = () => {
  const a = +$('rFrom').value, b = Math.max(a, +$('rTo').value), q = $('rQ').value;
  const t0 = Math.max(0, phStart(a)), t1 = Math.min(DUR, phEnd(b)), name = ($('rName').value.trim() || 'WYHI') + (q === 'final' ? ' final' : ' draft');
  window.renderRange(t0, t1, Object.assign({ name }, RQ[q]));
};
$('stop').onclick = () => { if (window.__render) window.__render.stop = true; };

/* ---------- boot ---------- */
(async function main() {
  try {
    E = Engine(view); E.setSize(540, 960);
    MEDIA = await fetch('assets/media.json').then(r => r.json());
    $('media').innerHTML = MEDIA.map(m => `<button class="mi" data-id="${m.id}" title="Put ${m.label} on screen in the current phrase">${m.type === 'photo' ? `<img src="${m.src}" alt="">` : `<video src="${m.src}#t=1" muted preload="metadata"></video>`}<span>${m.id} · ${m.label}</span></button>`).join('');
    $('media').addEventListener('click', async e => { const b = e.target.closest('.mi'); if (!b) return; const k = phIdx(curT); snapshot(); EDIT.rows[k][0] = b.dataset.id; renderRows(); await applyEdit(); status(`${PH[k][2]} now shows ${labelOf(b.dataset.id)}.`); });
    const v = localStorage.getItem('wyhi-studio2-variant'); EDIT = loadStored(VARIANT[v] ? v : 'wyhi');
    if (!localStorage.getItem(LS(EDIT.variant))) { try { const old = JSON.parse(localStorage.getItem('wyhi-edit') || 'null'); if (old && old.rows) { EDIT = sanitizeEdit(Object.assign({}, old, { variant: VARIANT[old.variant] ? old.variant : 'wyhi' })); status('Brought over your edit from the previous studio.'); } } catch (e) { /* ignore */ } }
    renderAll(); renderEstimate(); rebuild(); E.setDetach(DET); drawTimeline();
    await ensureTargets();
    ready = true; window.__ready = true; needDraw = true; requestAnimationFrame(frame);
  } catch (e) { showErr(e); }
})();
