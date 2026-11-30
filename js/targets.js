'use strict';
/* =====================================================================================
   Particle targets: every subject becomes 524,288 points (position + colour + size).
   Photos are lifted into 3D by their AI depth maps; logo and titles are rasterised.
   ===================================================================================== */
const TW = 1024, TH = 512, NMAX = TW * TH, G1 = 1.32471795724474602596, A1 = 1 / G1, A2 = 1 / (G1 * G1);
const r2u = i => (.5 + A1 * i) % 1, r2v = i => (.5 + A2 * i) % 1, rnd = n => { const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };
const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('could not load ' + src)); i.src = src; });
function coverData(img, W, H, fx = .5, fy = .5) {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true });
  const s = Math.max(W / img.width, H / img.height), w = img.width * s, h = img.height * s;
  x.drawImage(img, clamp(W / 2 - fx * w, W - w, 0), clamp(H / 2 - fy * h, H - h, 0), w, h); return x.getImageData(0, 0, W, H).data;
}
/* Real-scale geometry (2026-11-30): the Large model's 16-bit map + <id>_geo.json from tools/make_geo.py (Apple Depth Pro's metric
   scale: 1/Z = a*d + b, and the focal length). Photos whose metric fit failed use GEO_PRIOR, the median shift b/a and lens of the
   photos that passed, so every photo goes through the same real-perspective path. GEO = false: the old normalised relief. */
const GEO = true, GEO_PRIOR = { c: .5, fov: 18 };
async function loadDepth(m, legacy = false) {   // legacy: the old maps (the combo shape keeps its tuned relief)
  if (GEO && !legacy) {
    const base = m.depth.replace(/_depth\.png$/, '');
    try {
      const r = await fetch(base + '_depthL.png');
      if (r.ok) {
        const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
        let g = null;
        try { const q = await fetch(base + '_geo.json'); if (q.ok) g = await q.json(); } catch (e) { /* no geo: the prior */ }
        const geo = g && g.a > 0 && g.fpx > 0 ? { c: g.b / g.a, fpx: g.fpx, zm: 1 / g.a, measured: true }
          : { c: GEO_PRIOR.c, fpx: .5 * bmp.width / Math.tan(GEO_PRIOR.fov * Math.PI / 360), zm: 0, measured: false };
        return { bmp, packed: true, geo };
      }
    } catch (e) { /* fall back to the old maps */ }
  }
  // the Small model's <id>_depth.png first (the user preferred it for the old relief: its softer depth bends where the Large
  // model's sharper <id>_depthL.png opened gaps on orbits); the 16-bit Large map only if a photo has no _depth.png
  for (const [src, packed] of [[m.depth, false], [m.depth.replace(/_depth\.png$/, '_depthL.png'), true]]) {
    try { const r = await fetch(src); if (!r.ok) continue; return { bmp: await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), packed }; }
    catch (e) { /* try the next one */ }
  }
  throw new Error('could not load the depth map for ' + m.id);
}
function coverDepth(D, W, H, fx = .5, fy = .5) {   // the depth cover-cropped exactly like coverData, as floats 0..1 (bilinear, no 8-bit rounding)
  return coverPacked(D.bmp, W, H, fx, fy, D.packed)[0];
}
function coverPacked(bmp, W, H, fx = .5, fy = .5, packed = true) {   // [depth (R,G 16-bit, or R 8-bit), B channel 0..1], cover-cropped like coverData
  const iw = bmp.width, ih = bmp.height, c = document.createElement('canvas'); c.width = iw; c.height = ih; const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(bmp, 0, 0); const p = x.getImageData(0, 0, iw, ih).data, sd = new Float32Array(iw * ih), sb = new Float32Array(iw * ih);
  for (let k = 0; k < iw * ih; k++) { sd[k] = packed ? (p[4 * k] * 256 + p[4 * k + 1]) / 65535 : p[4 * k] / 255; sb[k] = p[4 * k + 2] / 255; }
  const s = Math.max(W / iw, H / ih), ox = clamp(W / 2 - fx * iw * s, W - iw * s, 0), oy = clamp(H / 2 - fy * ih * s, H - ih * s, 0), od = new Float32Array(W * H), ob = new Float32Array(W * H);
  for (let Y = 0; Y < H; Y++) { const sy = clamp((Y + .5 - oy) / s - .5, 0, ih - 1), y0 = Math.floor(sy), y1 = Math.min(ih - 1, y0 + 1), ty = sy - y0;
    for (let X = 0; X < W; X++) { const sx = clamp((X + .5 - ox) / s - .5, 0, iw - 1), x0 = Math.floor(sx), x1 = Math.min(iw - 1, x0 + 1), tx = sx - x0,
        a = y0 * iw + x0, b = y0 * iw + x1, c2 = y1 * iw + x0, d = y1 * iw + x1, w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
      od[Y * W + X] = sd[a] * w00 + sd[b] * w10 + sd[c2] * w01 + sd[d] * w11; ob[Y * W + X] = sb[a] * w00 + sb[b] * w10 + sb[c2] * w01 + sb[d] * w11; } }
  return [od, ob];
}
const newT = () => ({ pos: new Float32Array(NMAX * 4), col: new Uint8ClampedArray(NMAX * 4), gain: 1, video: null });
let SZ = 64;
function setP(T, i, x, y, z, w, r, g, b) { const o = 4 * i, P = T.pos, C = T.col; P[o] = x; P[o + 1] = y; P[o + 2] = z; P[o + 3] = w; C[o] = r; C[o + 1] = g; C[o + 2] = b; C[o + 3] = SZ; }
function dust(T, i, r0, r1, br) {
  const a = rnd(i * 1.7) * 6.2832, c = rnd(i * 2.3) * 2 - 1, s = Math.sqrt(1 - c * c), r = r0 + (r1 - r0) * Math.pow(rnd(i * 3.1), .7), v = br * (.45 + .55 * rnd(i * 5.3)), red = rnd(i * 4.7) > .95;
  SZ = 150; setP(T, i, Math.cos(a) * s * r, c * r * .6, Math.sin(a) * s * r, 1, red ? v * 255 : v * 205, red ? v * 40 : v * 210, red ? v * 55 : v * 225); SZ = 64;
}
/* ========================= AI depth -> clean 2.5D layers =========================
   The Depth Anything map is soft on edges, 8-bit and relative. It is cleaned before it becomes geometry:
   1 edge snap (no flying pixels / halo) - 2 edge-preserving smoothing - 3 Otsu split - 4 one continuous relief curve
   (surfaces fold, never tear) - 5 clean plate painted in behind the subject - 6 silhouette mask for 2.5D occlusion. */
const DREF = 3.2;   // reference camera distance: seen from here every particle lands exactly on its own photo pixel
function blur121(src, W, H, C) {   // separable [1 2 1] blur on a C-channel float image
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (y * W + x) * C, a = (y * W + Math.max(0, x - 1)) * C, b = (y * W + Math.min(W - 1, x + 1)) * C;
    for (let c = 0; c < C; c++) tmp[o + c] = (src[a + c] + 2 * src[o + c] + src[b + c]) * .25; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (y * W + x) * C, a = (Math.max(0, y - 1) * W + x) * C, b = (Math.min(H - 1, y + 1) * W + x) * C;
    for (let c = 0; c < C; c++) out[o + c] = (tmp[a + c] + 2 * tmp[o + c] + tmp[b + c]) * .25; }
  return out;
}
function boxBlur(src, W, H, R) {   // separable box blur of radius R (running sums, clamped edges)
  const n = W * H, t = new Float32Array(n), o = new Float32Array(n), d = 2 * R + 1;
  for (let y = 0; y < H; y++) { const r = y * W; let s = 0; for (let x = -R; x <= R; x++) s += src[r + clamp(x, 0, W - 1)];
    for (let x = 0; x < W; x++) { t[r + x] = s / d; s += src[r + Math.min(W - 1, x + R + 1)] - src[r + Math.max(0, x - R)]; } }
  for (let x = 0; x < W; x++) { let s = 0; for (let y = -R; y <= R; y++) s += t[clamp(y, 0, H - 1) * W + x];
    for (let y = 0; y < H; y++) { o[y * W + x] = s / d; s += t[Math.min(H - 1, y + R + 1) * W + x] - t[Math.max(0, y - R) * W + x]; } }
  return o;
}
function softenSteps(z, member, W, H, R = 14, CAPS = .04) {
  // smooth local surface of the layer = normalised 3-pass box blur (~Gaussian, sigma ~ 1.7 R px) over the layer's own pixels only;
  // each pixel's deviation from it goes through CAPS * tanh(e / CAPS) (symmetric: steps forward and back both shrink)
  const n = W * H, a = new Float32Array(n), w = new Float32Array(n);
  for (let k = 0; k < n; k++) if (member(k)) { a[k] = z[k]; w[k] = 1; }
  let ab = a, wb = w; for (let p = 0; p < 3; p++) { ab = boxBlur(ab, W, H, R); wb = boxBlur(wb, W, H, R); }
  for (let k = 0; k < n; k++) if (w[k] && wb[k] > .05) { const base = ab[k] / wb[k], e = z[k] - base; z[k] = base + CAPS * Math.tanh(e / CAPS); }
}
function dirMin(src, W, H, R, dx, dy) {   // min over the R pixels on ONE side of each pixel (dx/dy = -1/0/1), excluding the pixel itself
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let m = 9;
    for (let s = 1; s <= R; s++) { const xx = x + dx * s, yy = y + dy * s; if (xx < 0 || xx >= W || yy < 0 || yy >= H) break; const v = src[yy * W + xx]; if (v < m) m = v; }
    out[y * W + x] = m; }
  return out;
}
function capThin(z, member, W, H, RB = 16, CAP = .03) {   // step 4b of depthLayers, also used by the baked layers; returns how many pixels moved > .01
  // Thin protrusions only (lower surface of the same layer on both sides - left+right or above+below - within RB px) are pulled back
  // to at most ~CAP in front of it with a soft tanh curve. Faces and body relief pass unchanged; the rim of a large surface is left alone.
  const n = W * H, v = new Float32Array(n); let moved = 0;
  for (let k = 0; k < n; k++) v[k] = member(k) ? z[k] : 9;   // other layer ignored
  const mL = dirMin(v, W, H, RB, -1, 0), mR = dirMin(v, W, H, RB, 1, 0), mU = dirMin(v, W, H, RB, 0, -1), mD = dirMin(v, W, H, RB, 0, 1);
  for (let k = 0; k < n; k++) {
    if (v[k] > 5) continue;
    const h = mL[k] < 5 && mR[k] < 5 ? Math.max(mL[k], mR[k]) : 9, vv = mU[k] < 5 && mD[k] < 5 ? Math.max(mU[k], mD[k]) : 9, base = Math.min(h, vv), e = z[k] - base;
    if (base < 5 && e > 0) { const zn = base + CAP * Math.tanh(e / CAP); if (z[k] - zn > .01) moved++; z[k] = zn; }
  }
  return moved;
}
function rangeFilter(d, W, H, R) {   // local min and max in a (2R+1)^2 window (separable)
  const n = W * H, a = new Float32Array(n), b = new Float32Array(n), mn = new Float32Array(n), mx = new Float32Array(n);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let lo = 2, hi = -2; for (let j = Math.max(0, x - R), e = Math.min(W - 1, x + R); j <= e; j++) { const v = d[y * W + j]; if (v < lo) lo = v; if (v > hi) hi = v; } a[y * W + x] = lo; b[y * W + x] = hi; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let lo = 2, hi = -2; for (let j = Math.max(0, y - R), e = Math.min(H - 1, y + R); j <= e; j++) { const k = j * W + x; if (a[k] < lo) lo = a[k]; if (b[k] > hi) hi = b[k]; } mn[y * W + x] = lo; mx[y * W + x] = hi; }
  return [mn, mx];
}
function pushPull(val, wt, W, H, C) {   // fills every pixel of weight 0 from the valid pixels around it (smooth, seam-free inpaint)
  const L = [{ v: Float32Array.from(val), w: Float32Array.from(wt), W, H }];
  while (L[L.length - 1].W > 1 || L[L.length - 1].H > 1) {
    const s = L[L.length - 1], w2 = Math.ceil(s.W / 2), h2 = Math.ceil(s.H / 2), v = new Float32Array(w2 * h2 * C), w = new Float32Array(w2 * h2);
    for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) { const q = y * w2 + x; let ws = 0;
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const sx = 2 * x + dx, sy = 2 * y + dy; if (sx >= s.W || sy >= s.H) continue; const k = sy * s.W + sx, a = s.w[k]; if (a <= 0) continue; ws += a; for (let c = 0; c < C; c++) v[q * C + c] += a * s.v[k * C + c]; }
      if (ws > 0) { for (let c = 0; c < C; c++) v[q * C + c] /= ws; w[q] = Math.min(1, ws); } }
    L.push({ v, w, W: w2, H: h2 });
  }
  for (let l = L.length - 2; l >= 0; l--) { const f = L[l], c = L[l + 1];
    for (let y = 0; y < f.H; y++) { const cy = clamp((y + .5) / 2 - .5, 0, c.H - 1), y0 = Math.floor(cy), y1 = Math.min(c.H - 1, y0 + 1), ty = cy - y0;
      for (let x = 0; x < f.W; x++) { const k = y * f.W + x, a = f.w[k]; if (a >= 1) continue;
        const cx = clamp((x + .5) / 2 - .5, 0, c.W - 1), x0 = Math.floor(cx), x1 = Math.min(c.W - 1, x0 + 1), tx = cx - x0, i00 = (y0 * c.W + x0) * C, i10 = (y0 * c.W + x1) * C, i01 = (y1 * c.W + x0) * C, i11 = (y1 * c.W + x1) * C;
        for (let ch = 0; ch < C; ch++) f.v[k * C + ch] = a * f.v[k * C + ch] + (1 - a) * ((c.v[i00 + ch] * (1 - tx) + c.v[i10 + ch] * tx) * (1 - ty) + (c.v[i01 + ch] * (1 - tx) + c.v[i11 + ch] * tx) * ty);
        f.w[k] = 1; } } }
  return L[0].v;
}
function splitDepth(d) {   // 3-class Otsu (far / mid / near); the lower cut separates the far background from everything in front of it,
  // so a person stays whole even when crowd heads or the decks are nearer than they are (2-class Otsu cut p5, p6 and p8 through the person)
  const h = new Float64Array(256); for (let i = 0; i < d.length; i += 3) h[Math.round(clamp(d[i], 0, 1) * 255)]++;
  const P = new Float64Array(257), S = new Float64Array(257); for (let i = 0; i < 256; i++) { P[i + 1] = P[i] + h[i]; S[i + 1] = S[i] + i * h[i]; }
  const cls = (a, b) => { const w = P[b] - P[a]; return w > 0 ? (S[b] - S[a]) ** 2 / w : 0; };
  let best = -1, t1 = 77; for (let a = 1; a < 255; a++) { const ca = cls(0, a); for (let b = a + 1; b < 256; b++) { const v = ca + cls(a, b) + cls(b, 256); if (v > best) { best = v; t1 = a; } } }
  // The cut can still sit just above a group standing at mid depth (p15: two performers on a raised stage at d ~ 0.17-0.27, cut at 0.28).
  // If more than 4% of the frame lies within 0.12 below the cut and a clear valley (< 30% of that band's density) lies below the group,
  // move the cut into that valley - but never under 0.08, where it would pull in the background itself.
  const n = P[256], hs = new Float64Array(256);
  for (let i = 0; i < 256; i++) { let s = 0, w = 0; for (let j = -3; j <= 3; j++) { const q = i + j; if (q < 0 || q > 255) continue; const g = Math.exp(-j * j / 4.5); s += g * h[q]; w += g; } hs[i] = s / w; }
  const b0 = Math.max(0, t1 - 31), band = P[t1] - P[b0];
  if (n > 0 && band / n > .04) {
    let vi = -1, vmin = Infinity; for (let i = Math.max(21, t1 - 52); i <= t1 - 20; i++) if (hs[i] < vmin) { vmin = hs[i]; vi = i; }
    if (vi > 0 && vmin < .3 * band / (t1 - b0)) t1 = vi;
  }
  return clamp(t1 / 255, .08, .72);
}
const pctl = (h, p) => { let tot = 0; for (let i = 0; i < 256; i++) tot += h[i]; let acc = 0; for (let i = 0; i < 256; i++) { acc += h[i]; if (tot && acc >= p * tot) return i / 255; } return .5; };
/* Step 4 with real scale (geo = {c, tr, zm}: 1/Z ~ d + c, tr = tan of the frame's half height through the real lens, zm = metres per
   unit of 1/(d + c), 0 if unmeasured). Depth is taken relative to the subject's median distance Zs and scaled so the subject keeps its
   real proportions: one metre of depth at the subject is as long as one metre across it (the reference camera at DREF sees the frame
   with tan = 1/DREF, the real lens with tr). Telephoto close-ups would come out several frame-heights deep, so the subject's own
   scale is capped at GEO_GMAX; the background still sits at its full real distance behind the subject's far side (the split th), and
   then far things are eased into GEO_FAR units behind the subject, near things (props, floors in front) into GEO_NEAR in front.
   (A cap on the subject class's whole span was tried first: that class holds floors and props too, so it flattened p11/p12 5x.
   A/B 2026-11-30: GMAX 3.5 / NEAR 1.1 shredded turned views - decks and stage edges swept across the figure - so the subject keeps
   about 1.6 and near things at most ~0.45; the background distance is the safe parallax.) */
const GEO_ZS = .15, GEO_FAR = 2.2, GEO_NEAR = .45, GEO_GMAX = 1.6;
function geoZ(d2, fgw, n, geo, th) {
  const c = geo.c, qs0 = []; for (let k = 0; k < n; k += 3) if (fgw[k] > .5) qs0.push(d2[k] + c);
  qs0.sort((a, b) => a - b); const qs = qs0.length ? qs0[qs0.length >> 1] : .8 + c, qmin = Math.max(.004, qs / 25);
  const gain0 = (DREF - GEO_ZS) / (DREF * geo.tr), gS = Math.min(gain0, GEO_GMAX), gB = gain0 - gS;   // engine units per unit of Z/Zs
  const zr = d => qs / Math.max(d + c, qmin), zth = zr(th);   // Z / Zs; zth: at the subject / background split
  const z = new Float32Array(n);
  for (let k = 0; k < n; k++) { const r = zr(d2[k]), o = gS * (r - 1) + gB * Math.max(0, r - zth);
    z[k] = GEO_ZS - (o > 0 ? GEO_FAR * Math.tanh(o / GEO_FAR) : -GEO_NEAR * Math.tanh(-o / GEO_NEAR)); }
  // a body is ~0.25 m deep: in engine units at the subject (metres known) or a fixed share (prior)
  const zsM = geo.zm ? geo.zm / qs : 0, body = clamp(zsM ? gS * .25 / zsM : .1, .04, .2);
  return { z, gain: gS, gain0, body, zsM };
}
function depthLayers(px, depth, W, H, geo = null) {   // px: RGBA bytes, depth: Float32 0..1 (near = 1), both W x H
  const n = W * H, col = new Float32Array(n * 3), d0 = new Float32Array(n);
  for (let k = 0; k < n; k++) { d0[k] = depth[k]; col[3 * k] = px[4 * k]; col[3 * k + 1] = px[4 * k + 1]; col[3 * k + 2] = px[4 * k + 2]; }
  // 1 - edge snap: a pixel on a depth step joins the side whose colour it matches (depth breaks ties) -> no flying pixels, no halo
  const R = 4, [mn, mx] = rangeFilter(d0, W, H, R), d1 = d0.slice();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x, lo = mn[k], rg = mx[k] - lo; if (rg < .08) continue;
    const mid = lo + rg / 2, band = rg * .2, v0 = d0[k]; let nf = 0, nb = 0, fd = 0, bd = 0, fr = 0, fg = 0, fb = 0, br = 0, bg = 0, bb = 0;
    for (let j = Math.max(0, y - R), je = Math.min(H - 1, y + R); j <= je; j++) for (let i = Math.max(0, x - R), ie = Math.min(W - 1, x + R); i <= ie; i++) {
      const q = j * W + i, v = d0[q];
      if (v > mid + band) { nf++; fd += v; fr += col[3 * q]; fg += col[3 * q + 1]; fb += col[3 * q + 2]; }
      else if (v < mid - band) { nb++; bd += v; br += col[3 * q]; bg += col[3 * q + 1]; bb += col[3 * q + 2]; }
    }
    if (!nf || !nb) continue;
    const r = col[3 * k], g = col[3 * k + 1], b = col[3 * k + 2], eF = (r - fr / nf) ** 2 + (g - fg / nf) ** 2 + (b - fb / nf) ** 2, eB = (r - br / nb) ** 2 + (g - bg / nb) ** 2 + (b - bb / nb) ** 2;
    const front = .55 * (eB / (eF + eB + 1)) + .45 * ((v0 - lo) / rg) > .5;
    if (front ? v0 > mid + band : v0 < mid - band) continue;   // already on its own side: keep its relief
    d1[k] = front ? fd / nf : bd / nb;
  }
  // 2 - edge-preserving smoothing: irons out 8-bit steps and AI noise inside each surface, never across a depth step
  let d2 = d1; const tmp = new Float32Array(n);
  for (let it = 0; it < 2; it++) { const o = new Float32Array(n);
    for (let pass = 0; pass < 2; pass++) { const s = pass ? tmp : d2, t = pass ? o : tmp;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = y * W + x, c = s[k]; let sum = 0, w = 0;
        for (let j = -2; j <= 2; j++) { const v = s[pass ? Math.min(H - 1, Math.max(0, y + j)) * W + x : y * W + Math.min(W - 1, Math.max(0, x + j))]; if (Math.abs(v - c) < .035) { sum += v; w++; } }
        t[k] = sum / w; } }
    d2 = o; }
  // 3 - subject / background split: everything Otsu puts in the near classes (d >= th) is fully subject; the soft 0.06 band lies just
  //     below th, so gradual surfaces cross it smoothly. (A crisp band was tried: it made p3's wall rim "subject", and subject layers that
  //     overlap on an orbit add up - the wall ghosted across his face. In the soft band that rim stays background, hidden by occlusion.)
  const th = splitDepth(d2), fgw = new Float32Array(n), fgm = new Float32Array(n), hF = new Float64Array(256), hB = new Float64Array(256);
  for (let k = 0; k < n; k++) { const f = smooth((d2[k] - th + .06) / .06); fgw[k] = f; fgm[k] = f > .5 ? 1 : 0; (f > .5 ? hF : hB)[Math.round(clamp(d2[k], 0, 1) * 255)]++; }
  // 4 - depth -> z: the AI relief, normalised per photo so faces never balloon, plus a POP step that sets the subject off its background
  const capF = Math.max(.02, pctl(hF, .985) - th), capB = Math.max(.02, th - pctl(hB, .015)), kF = clamp(.3 / Math.max(.06, capF), .25, .85), kB = clamp(.5 / Math.max(.06, capB), .3, 1.1), POP = .3;
  const zOf = (d, f) => { const e = d - th; return (e >= 0 ? kF * Math.min(e, 1.1 * capF) : kB * Math.max(e, -1.1 * capB)) - POP * (1 - f); };
  const G = geo ? geoZ(d2, fgw, n, geo, th) : null, z = G ? G.z : new Float32Array(n); if (!G) for (let k = 0; k < n; k++) z[k] = zOf(d2[k], fgw[k]);
  // 4b - cap local protrusions. A thin, very near object standing in front of a near surface of the SAME layer (p14's railing in front of
  //      the pavement: z 0.33 vs 0.06) uncovers that surface on orbits, and there is no particle layer behind it there (the clean plate sits
  //      at the far background). Pull anything more than ~CAP in front of the smooth local surface of its own layer back with a soft tanh
  //      curve: gaps shrink below the particle size. Faces and body relief (a few hundredths) pass unchanged; the subject/background pop
  //      is untouched because each layer is capped against itself.
  //      Only THIN protrusions count: lower surface on both sides (left+right or above+below) within RB px. The rim of a large near surface
  //      (p3's wall next to his face) has itself on one side, so it is left alone - bending such rims smeared the wall across the face.
  // real-scale geometry keeps much more of its steps (the volume fill below closes what orbits open); the old relief caps hard
  const CT = G ? [.1, .15] : [.03, .03], CS = G ? [.2, .35] : [.04, .04];
  const nCapped = capThin(z, k => fgm[k] === 1, W, H, 16, CT[0]);   // each layer is capped against itself (the count is for the subject)
  capThin(z, k => fgm[k] === 0, W, H, 16, CT[1]);
  // 4c - soften steps inside each layer (the user's "close the arm/hand tears"): an arm or hand in front of the body is too wide for the
  //      thin cap, so on orbits its outline tore open. Depth deviations from a smooth local surface of the same layer are compressed with
  //      a soft curve - an arm 0.1 in front of the chest comes back to ~0.05 - while face relief (a few hundredths) passes nearly unchanged.
  softenSteps(z, k => fgm[k] === 1, W, H, 14, CS[0]); softenSteps(z, k => fgm[k] === 0, W, H, 14, CS[1]);
  // 4d - volume (real-scale geometry only): how deep the subject's body runs behind each front pixel. Behind a protrusion (an arm in
  //      front of the chest) down to the subject's lower envelope (the farthest subject surface within ~25 px, smoothed), and near the
  //      outline at least the body depth, tapering inwards - so orbits show a solid figure and the sides of arms, not a cut-out card.
  let vol = null;
  if (G) {
    const zs = new Float32Array(n); for (let k = 0; k < n; k++) zs[k] = fgm[k] ? z[k] : 5;
    const env = rangeFilter(zs, W, H, 25)[0], ew = new Float32Array(n), ev = new Float32Array(n), fm = new Float32Array(n);
    for (let k = 0; k < n; k++) { const ok = fgm[k] && env[k] < 1.9; ew[k] = ok ? 1 : 0; ev[k] = ok ? env[k] : 0; fm[k] = fgm[k]; }
    let a = ev, w = ew, m = fm; for (let p = 0; p < 2; p++) { a = boxBlur(a, W, H, 12); w = boxBlur(w, W, H, 12); }
    for (let p = 0; p < 3; p++) m = boxBlur(m, W, H, 8);   // ~1 inside the subject, falling to ~0.5 on its outline
    vol = new Float32Array(n);
    for (let k = 0; k < n; k++) { if (!fgm[k]) continue;
      const under = w[k] > .05 ? a[k] / w[k] : z[k], edge = 1 - smooth((m[k] - .5) / .45);
      vol[k] = Math.max(0, Math.min(z[k] - under, .35), G.body * edge); }
  }
  // 5 - clean plate: background colour + depth painted in behind the subject and over a 2-px fringe ring around it
  const dil = rangeFilter(fgm, W, H, 2)[1], ring = new Uint8Array(n), wt = new Float32Array(n), pv = new Float32Array(n * 4);
  for (let k = 0; k < n; k++) { ring[k] = dil[k] > 0 && !fgm[k] ? 1 : 0; wt[k] = dil[k] > 0 ? 0 : 1; pv[4 * k] = col[3 * k]; pv[4 * k + 1] = col[3 * k + 1]; pv[4 * k + 2] = col[3 * k + 2]; pv[4 * k + 3] = z[k]; }
  const plate = pushPull(pv, wt, W, H, 4);
  // 6 - silhouette mask (1/3 res, soft) + the two depth planes the shader tests it at
  const MW = Math.ceil(W / 3), MH = Math.ceil(H / 3), mk = new Float32Array(MW * MH);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) mk[Math.floor(y / 3) * MW + Math.floor(x / 3)] += fgm[y * W + x] / 9;
  const mb = blur121(mk, MW, MH, 1), mask = new Uint8Array(MW * MH); for (let k = 0; k < mb.length; k++) mask[k] = Math.round(clamp(mb[k], 0, 1) * 255);
  // occlusion planes = the depth of the silhouette itself (subject pixels within 3 px of background), not of the whole subject:
  // whole-subject percentiles sat in front of the outline (near floors / hands), so the projected shadow missed the body and hid a strip of background beside it
  const zc = []; for (let y = 3; y < H - 3; y += 2) for (let x = 3; x < W - 3; x += 2) { const k = y * W + x; if (fgm[k] && (!fgm[k - 3] || !fgm[k + 3] || !fgm[k - 3 * W] || !fgm[k + 3 * W])) zc.push(z[k]); }
  zc.sort((a, b) => a - b); const zq = p => zc.length ? zc[Math.floor(p * (zc.length - 1))] : 0, zs = [zq(.35), zq(.65)];
  return { th, fgw, z, ring, plate, col: blur121(col, W, H, 3), mask, MW, MH, zs, capped: nCapped / Math.max(1, fgm.reduce((s, v) => s + v, 0)),
    vol, geo: G && { gain: G.gain, body: G.body, zsM: G.zsM } };
}
function portrait(img, D, fx, fy) {
  // real-scale geometry: tr = tan of the frame's half height through the photo's own lens (the frame is a cover crop of the photo)
  const W = 900, H = 1200, n = W * H, geo = D.geo ? { ...D.geo, tr: H / 2 / Math.max(W / D.bmp.width, H / D.bmp.height) / D.geo.fpx } : null;
  const L = depthLayers(coverData(img, W, H, fx, fy), coverDepth(D, W, H, fx, fy), W, H, geo), T = newT();
  // Importance sampling. The dim, defocused background layer (the clean plate under the subject included) gets density BGD; the subject layer
  // gets density 1 on top. So faces get ~1.5-2x the particles of uniform sampling and the background ~3-4x fewer, larger ones. Size compensates
  // density (light per area ~ density x size^2), so every layer keeps exactly the brightness it had with uniform sampling.
  // Overscan (the user's "no black edge wedges"): the background continues MX/MY px past every photo edge - the clean plate (artist
  // removed) mirrored at the edge, fading out towards the outer border - so strong orbits reveal a soft fade, not a black wedge.
  // Volume (real-scale geometry): where the body runs deep behind its front pixel (L.vol), up to VOLD more particles fill that depth,
  // hidden from the front by occlusion; on orbits they are the sides of arms and the figure's edge.
  const BGD = .25, MB = .6 * BGD, VOLD = .3, MX = Math.round(.08 * W), MY = Math.round(.08 * H), We = W + 2 * MX, He = H + 2 * MY;
  const volK = k => L.vol && L.vol[k] > 0 ? VOLD * smooth(L.vol[k] / .12) : 0;
  const dens = new Float32Array(We * He), rowC = new Float64Array(He + 1), colC = new Float32Array(We * He); let tot = 0;
  const mir = (q, N) => { q = ((q % (2 * N)) + 2 * N) % (2 * N); return q < N ? q : 2 * N - 1 - q; };
  for (let ye = 0; ye < He; ye++) for (let xe = 0; xe < We; xe++) { const x = xe - MX, y = ye - MY, k = y * W + x, d = x >= 0 && x < W && y >= 0 && y < H ? BGD + L.fgw[k] + volK(k) : MB; dens[ye * We + xe] = d; tot += d; }
  for (let y = 0; y < He; y++) { const o = y * We; let s = 0; for (let x = 0; x < We; x++) { s += dens[o + x]; colC[o + x] = s; } for (let x = 0; x < We; x++) colC[o + x] /= s; rowC[y + 1] = rowC[y] + s; }
  for (let y = 1; y <= He; y++) rowC[y] /= rowC[He];
  const mean = tot / n, sz = r => Math.min(200, Math.round(64 * Math.sqrt(mean / r)));   // size byte for a layer of relative density r (64 = 1x; brightness as before)
  // particle size is in world units: with real-scale depth the background sits metres back, so it grows with distance to keep its
  // on-screen size (and light) - otherwise far layers shrank into dim grit
  const szd = (r, z) => L.geo ? Math.min(255, Math.round(sz(r) * clamp((DREF - z) / (DREF - GEO_ZS), .6, 1.9))) : sz(r);
  let ls = 0, ln = 0; const fX = [], fY = [], fZ = [];   // subject positions -> the focus point (median)
  for (let i = 0; i < NMAX; i++) {
    // the R2 point warped through the density's inverse CDF: still low-discrepancy, so every prefix (preview / draft counts) stays even
    const a = r2v(i), b = r2u(i); let lo = 0, hi = He - 1; while (lo < hi) { const md = (lo + hi) >> 1; if (rowC[md + 1] < a) lo = md + 1; else hi = md; }
    const ye = lo, o = ye * We, ty = clamp((a - rowC[ye]) / Math.max(1e-12, rowC[ye + 1] - rowC[ye]), 0, 1); let l2 = 0, h2 = We - 1;
    while (l2 < h2) { const md = (l2 + h2) >> 1; if (colC[o + md] < b) l2 = md + 1; else h2 = md; }
    const xe = l2, c0 = xe ? colC[o + xe - 1] : 0, tx = clamp((b - c0) / Math.max(1e-9, colC[o + xe] - c0), 0, 1), u = (xe - MX + tx) / W, v = (ye - MY + ty) / H;
    const x = xe - MX, y = ye - MY;
    if (x < 0 || x >= W || y < 0 || y >= H) {   // overscan margin: mirrored clean plate, fading out
      const k = mir(y, H) * W + mir(x, W), z = L.plate[4 * k + 3], s = (DREF - z) / DREF;
      const fade = (1 - smooth(x < 0 ? -x / MX : x >= W ? (x - W + 1) / MX : 0)) * (1 - smooth(y < 0 ? -y / MY : y >= H ? (y - H + 1) / MY : 0));
      T.pos.set([(u * 2 - 1) * .75 * s, (1 - 2 * v) * s, z, .25], 4 * i);
      T.col[4 * i] = L.plate[4 * k] * fade; T.col[4 * i + 1] = L.plate[4 * k + 1] * fade; T.col[4 * i + 2] = L.plate[4 * k + 2] * fade; T.col[4 * i + 3] = szd(MB, z);
      continue;
    }
    const k = y * W + x, f = L.fgw[k], vk = volK(k), pick = rnd(i * .7071 + 11.3) * (BGD + f + vk);
    // on the subject, a share BGD/(BGD+f+vk) of the particles paints the clean plate behind it (hidden by occlusion until the camera reveals it)
    // and a share vk/(...) fills the body's depth behind the front pixel (darker inside); the fringe ring takes plate colour
    const plate = f > .5 && pick < BGD, inVol = !plate && vk > 0 && pick < BGD + vk, usePlate = plate || L.ring[k], c = usePlate ? L.plate : L.col, ci = usePlate ? 4 * k : 3 * k;
    const tv = inVol ? rnd(i * 1.618 + 4.2) : 0, sh = 1 - .15 * tv;
    const z = plate ? L.plate[4 * k + 3] : L.z[k] - tv * (inVol ? L.vol[k] : 0), s = (DREF - z) / DREF;   // ray-correct: slide each particle along its camera ray, so layers line up from the front
    T.pos.set([(u * 2 - 1) * .75 * s, (1 - 2 * v) * s, z, plate ? .25 : .25 + .75 * f], 4 * i);
    T.col[4 * i] = c[ci] * sh; T.col[4 * i + 1] = c[ci + 1] * sh; T.col[4 * i + 2] = c[ci + 2] * sh; T.col[4 * i + 3] = szd(plate ? BGD : inVol ? vk : f > .5 ? f : BGD + f, z);
    if (f > .5 && !plate && !inVol && i % 7 === 0) { ls += .2126 * (c[ci] / 255) ** 2.2 + .7152 * (c[ci + 1] / 255) ** 2.2 + .0722 * (c[ci + 2] / 255) ** 2.2; ln++;
      if (i % 49 === 0) { fX.push(T.pos[4 * i]); fY.push(T.pos[4 * i + 1]); fZ.push(z); } }
  }
  // focus point (studio3 autofocus): the subject's median position, so deep relief and spins keep the artist sharp
  const med = a => { a.sort((p, q) => p - q); return a.length ? a[a.length >> 1] : 0; };
  if (fZ.length > 50) T.fp = [med(fX), med(fY), med(fZ)];
  T.gain = clamp(.2 / Math.max(.02, ls / Math.max(1, ln)), .55, 2.4); T.mask = L.mask; T.maskW = L.MW; T.maskH = L.MH; T.zs = L.zs; return T;
}
/* ========== baked two-layer photos (tools/bake_layers.py) ==========
   The artist is cut out by an AI matte (BiRefNet), not guessed from depth thresholds: <id>_fg.jpg (edge colour decontaminated) +
   <id>_fgL.png (artist depth R,G; matte B), over <id>_plate.jpg (background with the artist removed, LaMa) + <id>_bgL.png (its depth). */
// OFF (2026-11-29): the matte-only subject made scenes worse - on p2 the AI cut-out picked the light beams as "the artist", and on p1 the
// decks fell into the dim background (the depth split brings forward everything near, which gives the scenes their punch).
// Kept switchable while the bake is reworked to combine the matte with the depth split.
const USE_BAKED = false;
async function loadBaked(m) {   // null when the photo has not been baked
  const base = m.src.replace(/\.[^./]+$/, ''), bmp = async u => { const r = await fetch(u); if (!r.ok) throw new Error(u); return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); };
  try { const [fgL, bgL, fg, plate] = await Promise.all([bmp(base + '_fgL.png'), bmp(base + '_bgL.png'), loadImg(base + '_fg.jpg'), loadImg(base + '_plate.jpg')]); return { fgL, bgL, fg, plate }; }
  catch (e) { return null; }
}
function bakedLayers(F, dF, A, P, dB, W, H) {
  const n = W * H, hF = new Float64Array(256), hB = new Float64Array(256);
  for (let k = 0; k < n; k++) { if (A[k] > .5) hF[Math.round(clamp(dF[k], 0, 1) * 255)]++; else hB[Math.round(clamp(dB[k], 0, 1) * 255)]++; }
  // the same depth -> z curve as depthLayers, hinged at the artist's far side (10th percentile of the artist's depth)
  const th = pctl(hF, .1), capF = Math.max(.02, pctl(hF, .985) - th), capB = Math.max(.02, th - pctl(hB, .015)), kF = clamp(.3 / Math.max(.06, capF), .25, .85), kB = clamp(.5 / Math.max(.06, capB), .3, 1.1), POP = .3;
  const zF = new Float32Array(n), zB = new Float32Array(n), near = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    zF[k] = kF * clamp(dF[k] - th, -.5 * capF, 1.1 * capF);
    const e = dB[k] - th; near[k] = smooth((e + .06) / .06);   // background things as near as the artist (crowd hands in front) are not pushed back
    zB[k] = (e >= 0 ? kF * Math.min(e, 1.1 * capF) : kB * Math.max(e, -1.1 * capB)) - POP * (1 - near[k]);
  }
  capThin(zF, k => A[k] > .5, W, H); capThin(zB, () => true, W, H);   // thin protrusions (railing bars, raised hands) within each layer
  const MW = Math.ceil(W / 3), MH = Math.ceil(H / 3), mk = new Float32Array(MW * MH);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) mk[Math.floor(y / 3) * MW + Math.floor(x / 3)] += A[y * W + x] / 9;
  const mb = blur121(mk, MW, MH, 1), mask = new Uint8Array(MW * MH); for (let k = 0; k < mb.length; k++) mask[k] = Math.round(clamp(mb[k], 0, 1) * 255);
  const zc = []; for (let y = 3; y < H - 3; y += 2) for (let x = 3; x < W - 3; x += 2) { const k = y * W + x; if (A[k] > .5 && (A[k - 3] < .5 || A[k + 3] < .5 || A[k - 3 * W] < .5 || A[k + 3 * W] < .5)) zc.push(zF[k]); }
  zc.sort((a, b) => a - b); const zq = p => zc.length ? zc[Math.floor(p * (zc.length - 1))] : 0;
  const rgb = px => { const c = new Float32Array(n * 3); for (let k = 0; k < n; k++) { c[3 * k] = px[4 * k]; c[3 * k + 1] = px[4 * k + 1]; c[3 * k + 2] = px[4 * k + 2]; } return blur121(c, W, H, 3); };
  return { th, A, zF, zB, near, F: rgb(F), P: rgb(P), mask, MW, MH, zs: [zq(.35), zq(.65)], area: hF.reduce((s, v) => s + v, 0) / n };
}
function portraitBaked(B, fx, fy) {   // null if the matte found no artist (the depth-only path is used then)
  const W = 900, H = 1200, n = W * H, [dF, A] = coverPacked(B.fgL, W, H, fx, fy), [dB] = coverPacked(B.bgL, W, H, fx, fy);
  const L = bakedLayers(coverData(B.fg, W, H, fx, fy), dF, A, coverData(B.plate, W, H, fx, fy), dB, W, H);
  if (L.area < .01) return null;
  // importance sampling as in portrait(): background layer (the plate, everywhere) at density BGD, artist layer at density = matte on top.
  // Artist particles keep full size, so their light per area equals the matte (soft hair edges come out translucent, no fringe);
  // background particles are larger in proportion to their lower density, so the plate keeps its brightness.
  const T = newT(), BGD = .25, dens = new Float32Array(n), rowC = new Float64Array(H + 1), colC = new Float32Array(n); let tot = 0;
  for (let k = 0; k < n; k++) { dens[k] = BGD + A[k]; tot += dens[k]; }
  for (let y = 0; y < H; y++) { const o = y * W; let s = 0; for (let x = 0; x < W; x++) { s += dens[o + x]; colC[o + x] = s; } for (let x = 0; x < W; x++) colC[o + x] /= s; rowC[y + 1] = rowC[y] + s; }
  for (let y = 1; y <= H; y++) rowC[y] /= rowC[H];
  const mean = tot / n, szF = Math.min(200, Math.round(64 * Math.sqrt(mean))), szB = Math.min(200, Math.round(64 * Math.sqrt(mean / BGD)));
  let ls = 0, ln = 0;
  for (let i = 0; i < NMAX; i++) {
    const a = r2v(i), b = r2u(i); let lo = 0, hi = H - 1; while (lo < hi) { const md = (lo + hi) >> 1; if (rowC[md + 1] < a) lo = md + 1; else hi = md; }
    const y = lo, o = y * W, ty = clamp((a - rowC[y]) / Math.max(1e-12, rowC[y + 1] - rowC[y]), 0, 1); let l2 = 0, h2 = W - 1;
    while (l2 < h2) { const md = (l2 + h2) >> 1; if (colC[o + md] < b) l2 = md + 1; else h2 = md; }
    const x = l2, c0 = x ? colC[o + x - 1] : 0, tx = clamp((b - c0) / Math.max(1e-9, colC[o + x] - c0), 0, 1), u = (x + tx) / W, v = (y + ty) / H, k = o + x;
    const front = A[k] > .02 && rnd(i * .7071 + 11.3) * (BGD + A[k]) >= BGD;   // a share A/(BGD+A) of the particles here are the artist
    const z = front ? L.zF[k] : L.zB[k], s = (DREF - z) / DREF, c = front ? L.F : L.P;
    T.pos.set([(u * 2 - 1) * .75 * s, (1 - 2 * v) * s, z, front ? 1 : .25 + .75 * L.near[k]], 4 * i);
    T.col[4 * i] = c[3 * k]; T.col[4 * i + 1] = c[3 * k + 1]; T.col[4 * i + 2] = c[3 * k + 2]; T.col[4 * i + 3] = front ? szF : szB;
    if (front && i % 7 === 0) { ls += .2126 * (c[3 * k] / 255) ** 2.2 + .7152 * (c[3 * k + 1] / 255) ** 2.2 + .0722 * (c[3 * k + 2] / 255) ** 2.2; ln++; }
  }
  T.gain = clamp(.2 / Math.max(.02, ls / Math.max(1, ln)), .55, 2.4); T.mask = L.mask; T.maskW = L.MW; T.maskH = L.MH; T.zs = L.zs; T.baked = true; return T;
}
function videoPlane(asp, rgbd) {   // positions are computed in the shader from (u, v); colours (and, for RGB-D clips, depth) come from the live frame
  // w = 2 + aspect: plain clip, relief from brightness. w = 10 + aspect: RGB-D clip (<id>_rgbd.mp4: colour on top, AI depth underneath).
  // w = 20 + aspect: RGB-D + motion push (<id>_rgbdp.mp4, stack 2.5: colour / depth / push Dx|Dy).
  // Overscan like the photos: (u, v) runs VM past every edge (the shader samples mirrored video there and the edge feather fades
  // it out), so ray-correct depth and camera moves never open black bands at the near edges. Size compensates the lower density.
  const T = newT(), w = (rgbd ? (rgbd.stack === 2.5 ? 20 : 10) : 2) + asp, VM = .07, VS = 1 + 2 * VM; SZ = Math.round(64 * VS);
  for (let i = 0; i < NMAX; i++) setP(T, i, r2u(i) * VS - VM, r2v(i) * VS - VM, 0, w, 128, 128, 128);
  SZ = 64; T.gain = rgbd && rgbd.gain ? rgbd.gain : 1.5; return T;   // RGB-D clips carry a per-clip brightness match (like the photo subject gain)
}
/* logo / titles: glyph or frame pixels become particles, the rest becomes dust.
   Importance sampling (as in portrait): a fixed share of all particles lands on the glyphs (and on the `inner` region, e.g. the
   photo inside the combo diamond), so strokes read as solid fine-grained lines at every preview count instead of a dotted
   scatter. The R2 point is warped through the density's inverse CDF, so every prefix stays even. Glyph particles get smaller
   to keep ~85% of the old light per area (size bytes stay far below the dust threshold). zj = depth jitter of the glyphs. */
function maskTarget(drawFn, extra, span = 2.8, inner = null, zj = .18) {
  const S = 1024, n = S * S, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d', { willReadFrequently: true }); drawFn(x, S);
  const m = x.getImageData(0, 0, S, S).data, T = newT(), acc = VARIANT[EDIT.variant].accent, cls = new Uint8Array(n);   // 2 glyph, 1 inner, 0 empty
  let nG = 0, nI = 0;
  for (let k = 0; k < n; k++) {
    if (m[4 * k + 3] > 100) { cls[k] = 2; nG++; }
    else if (inner && inner(((k % S) + .5) / S * span - span / 2, span / 2 - (Math.floor(k / S) + .5) / S * span)) { cls[k] = 1; nI++; }
  }
  const shG = nG ? .58 : 0, shI = nI ? .3 : 0, wG = nG ? shG / nG : 0, wI = nI ? shI / nI : 0, wD = (1 - shG - shI) / Math.max(1, n - nG - nI);
  const rowC = new Float64Array(S + 1), colC = new Float32Array(n);
  for (let y = 0; y < S; y++) {
    const o = y * S; let s = 0;
    for (let xx = 0; xx < S; xx++) { const k = o + xx; s += cls[k] === 2 ? wG : cls[k] === 1 ? wI : wD; colC[k] = s; }
    for (let xx = 0; xx < S; xx++) colC[o + xx] /= s || 1; rowC[y + 1] = rowC[y] + s;
  }
  for (let y = 1; y <= S; y++) rowC[y] /= rowC[S];
  const szG = Math.round(clamp(90 * Math.sqrt(.85 / Math.max(1e-9, wG * n)), 30, 96)), szI = Math.round(clamp(64 * Math.sqrt(1 / Math.max(1e-9, wI * n)), 30, 96));
  for (let i = 0; i < NMAX; i++) {
    const a = r2v(i), b = r2u(i); let lo = 0, hi = S - 1; while (lo < hi) { const md = (lo + hi) >> 1; if (rowC[md + 1] < a) lo = md + 1; else hi = md; }
    const y = lo, o = y * S, ty = clamp((a - rowC[y]) / Math.max(1e-12, rowC[y + 1] - rowC[y]), 0, 1); let l2 = 0, h2 = S - 1;
    while (l2 < h2) { const md = (l2 + h2) >> 1; if (colC[o + md] < b) l2 = md + 1; else h2 = md; }
    const xx = l2, c0 = xx ? colC[o + xx - 1] : 0, tx = clamp((b - c0) / Math.max(1e-9, colC[o + xx] - c0), 0, 1), k = o + xx;
    const X = ((xx + tx) / S - .5) * span, Y = (.5 - (y + ty) / S) * span;
    if (cls[k] === 2) { const q = 4 * k, isHot = m[q + 1] < 128, br = 225 + 30 * rnd(i * 9.7); SZ = szG; setP(T, i, X, Y, (rnd(i * 6.3) - .5) * zj, 1, isHot ? acc[0] * 255 : br, isHot ? acc[1] * 255 : br, isHot ? acc[2] * 255 : br); SZ = 64; }
    else if (cls[k] === 1 && extra) { SZ = szI; const ok = extra(T, i, X, Y); SZ = 64; if (!ok) dust(T, i, 1.7, 5.5, .2); }
    else dust(T, i, 1.7, 5.5, .2);
  }
  return T;
}
/* shrink a shape target to fit the 9:16 frame: positions and particle sizes scale together (same light per area); dust stays put */
const LOGO_FIT = .5;   // the double diamond is ~2.4 units wide; a vertical frame shows ~1.3 at the usual camera distance
function fitT(T, k) {
  const P = T.pos, C = T.col;
  for (let i = 0; i < NMAX; i++) { const o = 4 * i; if (C[o + 3] >= 120) continue; P[o] *= k; P[o + 1] *= k; P[o + 2] *= k; C[o + 3] = Math.max(8, Math.round(C[o + 3] * k)); }
  return T;
}
const LOGO = (() => { const G = window.BRAND ? window.BRAND.geo : { aspect: 1.32 }, D = .92; return { D, CX: clamp(G.aspect - 1, .2, .5) * D, BW: .13 * D }; })();
function drawLogo(x, S) {
  const sc = S / 2.8; x.save(); x.translate(S / 2, S / 2); x.scale(sc, -sc); x.strokeStyle = '#fff'; x.lineWidth = LOGO.BW; x.lineJoin = 'miter';
  for (const cx of [-LOGO.CX, LOGO.CX]) { x.beginPath(); x.moveTo(cx, LOGO.D); x.lineTo(cx + LOGO.D, 0); x.lineTo(cx, -LOGO.D); x.lineTo(cx - LOGO.D, 0); x.closePath(); x.stroke(); } x.restore();
}
function drawTitle(lines, hotWord) {
  return (x, S) => {
    // auto-fit: the widest line takes at most 80% of the canvas, so no glyph is ever cut at the edge (a fixed 210 px clipped the W and R)
    const setFont = sz => { x.font = `700 ${sz}px Bahnschrift, "Arial Narrow", sans-serif`; try { x.fontStretch = 'condensed'; } catch (e) { /* older canvas */ } };
    let size = lines.length > 1 ? 210 : 230; x.textBaseline = 'middle'; setFont(size);
    if ('letterSpacing' in x) x.letterSpacing = '6px';
    const widest = Math.max(...lines.map(ln => x.measureText(ln).width));
    if (widest > S * .8) { size = Math.floor(size * S * .8 / widest); setFont(size); }
    lines.forEach((ln, i) => {
      const y = S / 2 + (i - (lines.length - 1) / 2) * size * 1.02, words = ln.split(' '); let px = S / 2 - x.measureText(ln).width / 2;
      x.textAlign = 'left'; words.forEach(w => { x.fillStyle = w === hotWord ? '#ff0000' : '#ffffff'; x.fillText(w, px, y); px += x.measureText(w + ' ').width; });
    });
  };
}
let MEDIA = [];
const VIDEOS = {};
async function buildTarget(id) {
  if (id === 'nebula') { const T = newT(); for (let i = 0; i < NMAX; i++) dust(T, i, .6, 6.5, .55); return T; }
  if (id === 'logo') return fitT(maskTarget(drawLogo, null, 2.8, null, .1), LOGO_FIT);
  if (id === 'title') return maskTarget(drawTitle(['WHERE YOUR', 'HEART IS'], 'HEART'), null, 1.35, null, .03);
  if (id === 'js') return maskTarget(drawTitle(['JOHN', 'SUMMIT'], null), null, 1.35, null, .03);
  if (id === 'eo') return maskTarget(drawTitle(['EXPERTS', 'ONLY'], null), null, 1.35, null, .03);
  if (id === 'combo') {   // the Chicago shot inside the left diamond, layered by its cleaned AI depth
    const m = MEDIA.find(x => x.id === 'p6'), N = 600, img = await loadImg(m.src), D = await loadDepth(m, true), L = depthLayers(coverData(img, N, N, .45, .3), coverDepth(D, N, N, .45, .3), N, N);
    const inLeft = (X, Y) => Math.abs(X + LOGO.CX) + Math.abs(Y) < LOGO.D - LOGO.BW * .9;
    return fitT(maskTarget(drawLogo, (T, i, X, Y) => {
      if (!inLeft(X, Y)) return false;
      const qx = Math.min(N - 1, Math.floor((X + LOGO.CX + LOGO.D) / (2 * LOGO.D) * N)), qy = Math.min(N - 1, Math.floor((LOGO.D - Y) / (2 * LOGO.D) * N)), k = qy * N + qx, c = L.ring[k] ? L.plate : L.col, ci = L.ring[k] ? 4 * k : 3 * k;
      setP(T, i, X, Y, L.z[k] * .5, .25 + .75 * L.fgw[k], c[ci], c[ci + 1], c[ci + 2]); return true; }, 2.8, inLeft, .1), LOGO_FIT);
  }
  const m = MEDIA.find(x => x.id === id);
  if (!m) throw new Error('unknown subject ' + id);
  if (m.type === 'photo') {   // baked two layers (AI matte + inpainted plate) when enabled and available, else the depth-only path
    const B = USE_BAKED && await loadBaked(m), TB = B && portraitBaked(B, m.fx, m.fy);
    return TB || portrait(await loadImg(m.src), await loadDepth(m), m.fx, m.fy);
  }
  const v = await getVideo(m); const T = videoPlane(v.el.videoWidth / (v.el.videoHeight / (v.rgbd ? v.rgbd.stack || 2 : 1)), v.rgbd); T.video = v; return T;
}
function getVideo(m) {   // prefers the RGB-D version (<id>_rgbd.mp4 + its .json, made by tools/make_depth.py --video), else the plain clip
  if (VIDEOS[m.id]) return VIDEOS[m.id];
  VIDEOS[m.id] = (async () => {
    const base = m.src.replace(/\.[^./]+$/, ''); let rgbd = null, kind = '';   // any container: the RGB-D clip is always <id>_rgbd.mp4
    // _rgbdp (tools/make_flow.py: + flow-stabilised depth + motion push panel) first, then the plain RGB-D clip, then the clip itself
    for (const k of ['_rgbdp', '_rgbd']) {
      try { const r = await fetch(base + k + '.json'); if (r.ok) { rgbd = await r.json(); kind = k; break; } } catch (e) { /* next */ }
    }
    const src = rgbd ? base + kind + '.mp4' : m.src, el = document.createElement('video');
    el.src = src; el.muted = true; el.loop = false; el.playsInline = true; el.preload = 'auto'; el.crossOrigin = 'anonymous';
    await new Promise((res, rej) => { el.addEventListener('loadeddata', res, { once: true }); el.addEventListener('error', () => rej(new Error('could not load ' + src)), { once: true }); });
    return { el, m, tex: null, rgbd };
  })();
  const p = VIDEOS[m.id];
  p.catch(() => { if (VIDEOS[m.id] === p) delete VIDEOS[m.id]; });   // a failed load can be retried
  return p;
}
/* drop a cached clip so the next build loads it afresh (e.g. its RGB-D version has just been made); called by studio3 */
function forgetVideo(id) {
  const p = VIDEOS[id];
  if (!p) return;
  delete VIDEOS[id];
  p.then(v => { v.el.pause(); v.el.removeAttribute('src'); v.el.load(); }).catch(() => {});
}
