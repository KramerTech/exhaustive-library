/* ───────────────────────────── worker ───────────────────────────── */
const worker = new Worker(URL.createObjectURL(new Blob([`${makeEngine}
const E = makeEngine(${pages});
onmessage = ({ data: m }) => { let r = null, err = null; try { r = m.op === 'read' ? E.read(m.floor, m.section, m.slot) : m.op === 'locate' ? E.locate(m.text) : E.extent(); } catch (e) { err = String(e); } postMessage({ id: m.id, r, err }); };`], { type: 'text/javascript' })));
let jobId = 0; const jobs = new Map();
worker.onmessage = ({ data }) => { const j = jobs.get(data.id); jobs.delete(data.id); data.err ? j.no(new Error(data.err)) : j.ok(data.r); };
const ask = m => new Promise((ok, no) => { m.id = ++jobId; jobs.set(m.id, { ok, no }); worker.postMessage(m); });

/* ───────────────────────────── state ───────────────────────────── */
const $ = id => document.getElementById(id);
$('pages').value = $('pnum').max = $('totalPages').textContent = pages;
$('lengthLabel').textContent = pages === 1 ? '1 page' : pages + ' pages';
$('sizeExponent').textContent = commas(floorLog + lg(H / LY));
const positionKey = pages === 410 ? 'pos' : 'pos-' + pages;
function randomCoordinate(log) {
  const digits = Math.floor(log) + 1;
  return Big.random(NLIMB, digits, Math.floor(10 ** (log - digits + 5)));
}
const NLIMB = Math.ceil(halfLog / 4) + 1, VT = 120 * 0.44704, EYE = 1.65, CROUCH_EYE = .55, RAD = .28;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const S = {
  crouched: false, eye: EYE, walkSpeed: 0,
  floor: randomCoordinate(floorLog), section: randomCoordinate(sectionLog),
  x: 60 * BAY + 1, y: 0, z: -(EDGE + 1.15), yaw: -1.02, pitch: .02, vx: 0, vy: 0, vz: 0, air: false,
  mode: 'walk', v: 0, E: 0, acc: 0, und: 0, undS: 0, col: null, grab: null,
  toTop: Infinity, toEnd: Infinity, toTopEnd: Infinity,
  fell: -Infinity, el: 0, tod: 9 * 3600 + 14 * 60, day: 1, rate: -Infinity, rateS: -Infinity, light: 1,
};
let ext = null, epoch = 0;
let rankBase = [0, 0, 0];
function updateSpines() {
  U.uTopEnd.value = Math.max(-9e6, Math.min(9e6, S.toTopEnd));
  const u = U.uSpine.value;
  if ((tour && tour.n > 0 && tour.phase !== 'landed') || S.und || S.undS || S.col) { u[0] = -1; return; }
  u.set(rankBase);
}
const keys = {}, aim = { x: 0, y: 0 };
let locked = false, noLock = false, panel = null, hover = null, target = null, started = false;

/* ───────────────────────────── scene ───────────────────────────── */
const canvas = $('view');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
catch (e) { $('nogl').hidden = false; throw e; }
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(70, 1, .1, 3200); camera.rotation.order = 'YXZ';
let quality = Math.min(devicePixelRatio, matchMedia('(pointer: coarse)').matches ? 1.25 : 1.75);
const resize = () => { renderer.setPixelRatio(quality); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
addEventListener('resize', resize); resize();

const digits = new Uint8Array(TEXW * TEXH), digitTex = new THREE.DataTexture(digits, TEXW, TEXH, THREE.RedIntegerFormat, THREE.UnsignedByteType);
digitTex.internalFormat = 'R8UI'; digitTex.unpackAlignment = 1; U.uDigits.value = digitTex;
const serif = '"Young Serif", "Times New Roman", serif', sans = '"Libre Franklin", "Helvetica Neue", Arial, sans-serif';
await Promise.race([Promise.all(['100px "Young Serif"', '500 30px "Libre Franklin"', '600 30px "Libre Franklin"', '500 14px "Red Hat Mono"'].map(x => document.fonts.load(x))), new Promise(r => setTimeout(r, 2500))]).catch(() => {});
U.uGlyph.value = glyphAtlas(serif, sans); U.uSigns.value = signAtlas(serif, sans);
const world = buildWorld(scene), draw = makeSmear(renderer);

// the full storey number, unpacked one digit per texel for the wall shader
function refreshDigits() {
  const a = S.floor.a; for (let i = 0, p = 0; p < digits.length && i < a.length; i++) { let v = a[i]; for (let k = 0; k < 4; k++, p++) { const q = (v / 10) | 0; digits[p] = v - q * 10; v = q; } }
  digitTex.needsUpdate = true; U.uTop.value = S.floor.len - 1;
}
// The top walkway spans the whole building. Only the books end early.
function sectionLimits() {
  if (!ext) return;
  S.toEnd = Big.diff(ext.sections, S.section).small();
  const gap = Big.diff(ext.topSections, S.section);
  S.toTopEnd = gap.sign * gap.small();
}
function advanceSection(n) {
  spine.shiftRank(rankBase, n * spine.slots);
  S.toEnd -= n; S.toTopEnd -= n;
  U.uSecIndex.value = (U.uSecIndex.value + n % LOOP + LOOP) % LOOP;
}
function settle() {                              // after any jump: fill in unresolved digits, re-anchor the chunk
  S.floor.scramble(0, S.und); S.section.scramble(0, S.undS); S.und = S.undS = 0; S.acc = 0;
  if (S.floor.small() === 0) S.floor.add(1);
  if (S.section.small() === 0) S.section.add(1);
  if (ext) {
    if (S.floor.cmp(ext.floors) > 0) S.floor = ext.floors.clone();
    S.toTop = Big.diff(ext.floors, S.floor).small();
    if (S.section.cmp(ext.sections) > 0) S.section = ext.sections.clone();
    sectionLimits();
  }
  rankBase = spine.spineRank(S.floor.a, S.section.a);
  U.uSecIndex.value = S.section.mod(LOOP); epoch++; refreshDigits(); save();
}
function moveFloor(n) {
  const o = S.floor.low8();
  S.floor.add(n); S.toTop -= n; spine.shiftRank(rankBase, n * spine.floorStep);
  if (o + n < 0 || o + n >= 1e8) refreshDigits();
}
function moveSection(n) {
  if (n < 0 && S.section.small() <= 1 || n > 0 && S.toEnd <= 0) return false;
  S.section.add(n); advanceSection(n); return true;
}

/* ── remember the coordinates themselves in this browser ── */
const db = new Promise(ok => { try { const q = indexedDB.open('exhaustive-library', 1); q.onupgradeneeded = () => q.result.createObjectStore('s'); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); } catch { ok(null); } });
async function save() { const d = await db; if (!d || tour || S.mode !== 'walk' || !started) return; try { d.transaction('s', 'readwrite').objectStore('s').put({ f: S.floor.a.slice(), s: S.section.a.slice(), x: S.x, z: S.z, yaw: S.yaw, el: S.el, tod: S.tod, day: S.day }, positionKey); } catch {} }
async function load() { const d = await db; if (!d) return null; return new Promise(ok => { try { const q = d.transaction('s').objectStore('s').get(positionKey); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); } catch { ok(null); } }); }

/* ───────────────────────────── moving on foot ───────────────────────────── */
// solid things in wall coordinates: r along the rest area, d into the wall (walkway is d<0)
const SOLID = [[-400, .15, 0, 10], [2.75, 6.3, 0, .2], [7.5, 400, 0, .2], [11.73, 400, 0, 10], [0, 3, 5.1, 5.4], [2.75, 3, 0, 7], [1.42, 1.48, .5, 3.85], [5.8, 5.9, .2, 2.4], [5.8, 5.9, 3.4, 7], [2.75, 12, 6.8, 7.2],
  [9.9, 11.3, -.45, 0], [3, 3.5, 3, 3.8], [3, 3.65, 1.1, 1.6], [4.28, 4.32, 5.5, 6.8],
  ...[0, 1, 2, 3].map(k => [6.05 + 1.15 * k, 6.95 + 1.15 * k, 4.7, 6.7]), ...[0, 1, 2].map(k => [9.73, 11.68, .7 + 1.3 * k, 1.6 + 1.3 * k])];
const TOP_SOLID = [...SOLID, [.15, 1.45, 0, .16]];
const sideOf = () => S.z >= 0 ? 1 : -1;
function ground(r, d) {                          // storey-relative height of the floor surface (repeats every H)
  if (S.toTop === 0 && r < 1.45) return 0;
  if (r > 0 && r < 2.8 && d > .3 && d < 5.3) { const t = Math.min((d - .3) / 3.6, 1) * H / 2; return r < 1.45 ? t : -t; }
  return 0;
}
function collide() {
  const s = sideOf(), sgn = Math.abs(S.z); let r = S.x - SH, d = sgn - WALL;
  for (let pass = 0; pass < 2; pass++) for (const [a, A, b, B] of (S.toTop === 0 ? TOP_SOLID : SOLID)) {
    const cx = Math.max(a, Math.min(r, A)), cy = Math.max(b, Math.min(d, B)), dx = r - cx, dy = d - cy, q = dx * dx + dy * dy;
    if (q >= RAD * RAD) continue;
    if (q > 1e-9) { const l = Math.sqrt(q); r += dx / l * (RAD - l); d += dy / l * (RAD - l); }
    else { const o = [[r - a + RAD, -1, 0], [A - r + RAD, 1, 0], [d - b + RAD, 0, -1], [B - d + RAD, 0, 1]].sort((p, q) => p[0] - q[0])[0]; r += o[1] * o[0]; d += o[2] * o[0]; }
  }
  if (S.floor.small() > 1 && d < -WALK + .16 + RAD && !(S.air && S.y > RAIL - .1)) d = -WALK + .16 + RAD;
  S.x = r + SH; S.z = s * (WALL + d);
}
function wish() {
  let f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0), r = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  f -= touch.move.y; r += touch.move.x;
  if (panel) f = r = 0; const l = Math.max(1, Math.hypot(f, r)); f /= l; r /= l; const s = Math.sin(S.yaw), c = Math.cos(S.yaw);
  return [-s * f + c * r, -c * f - s * r];
}
function wrapX() {
  while (S.x < 0) { if (!moveSection(-1)) { S.x = .3; return; } S.x += LS; }
  while (S.x >= LS) { if (!moveSection(1)) { S.x = LS - .3; return; } S.x -= LS; }
  if (S.section.small() === 1 && S.x < .3) S.x = .3; if (S.toEnd === 0 && S.x > LS - .3) S.x = LS - .3;
}
// Metres of smear for a speed of 10^L m/s. None up to a sprinting 20 mph, easing in to about a hundredth
// of a second of exposure by 130 mph. Depends on speed alone, never on frame time.
function smearAt(L) { const v = 10 ** Math.min(L, 6), k = Math.max(0, Math.min(1, Math.log(v / 9) / Math.log(60 / 9))); return Math.min(600, .011 * v * k * k * (3 - 2 * k)); }
// Crossing a 3.81 cm upright at 0.25 m/s takes about 152 ms.
let slowWalkUntil = 0;
const BOOK_SPEED = 5 * 0.44704; // 5 mph in metres per second
function walk(dt, now) {
  const x0 = S.x, z0 = S.z;
  const [wx, wz] = wish(), run = keys.ShiftLeft || keys.ShiftRight ? 4.6 : now < slowWalkUntil ? .25 : 1.7, k = 1 - Math.exp(-dt * (S.air ? 2 : 12));
  S.vx += (wx * run - S.vx) * k; S.vz += (wz * run - S.vz) * k; S.rateS = -Infinity; S.blur = 0; let jumped = false;
  const inHall = Math.abs(S.z) < WALL;
  if (S.E > 0 && inHall) {                        // time-lapse walking: only the long axis is scaled
    const L = lg(Math.abs(S.vx) + 1e-12) + S.E, step = lg(dt) + L; if (Math.abs(S.vx) > .05) S.rate = L; else S.rate = -Infinity;
    if (Math.abs(S.vx) > .05) S.blur = smearAt(L);
    const cap = lg(60);                          // fastest honest on-screen scroll, m/s; beyond it sections are counted instead
    if (L < cap) S.x += S.vx * dt * 10 ** S.E;
    else if (Math.abs(S.vx) > .05) {
      const dir = Math.sign(S.vx), n = step - lg(LS); jumped = true; if (U.uBlurX.value < 4) { S.x += dir * 60 * dt; if (S.x < 0) S.x += LS; if (S.x >= LS) S.x -= LS; }
      S.rateS = L - lg(LS); let off = 0;
      if (n < 9) { S.acc += 10 ** n; const w = Math.floor(S.acc); S.acc -= w; if (w) { off = S.section.add(dir * w); advanceSection(dir * w); } }
      else {
        off = S.section.addLog(n, dir);
        S.undS = Math.max(S.undS, (Math.floor(n) - 10) >> 2);
        if (!S.undS) { rankBase = spine.spineRank(S.floor.a, S.section.a); sectionLimits(); }
        else S.toEnd = S.toTopEnd = Infinity;
      }
      if (off || S.section.small() === 0 || ext && S.section.cmp(ext.sections) >= 0) {
        S.undS = 0; if (dir < 0) { S.section.a.fill(0); S.section.a[0] = 1; S.section.t = 0; S.x = .5; } else { S.section = ext.sections.clone(); S.x = LS - .5; }
        S.E = 0; settle(); toast(dir < 0 ? 'Section 1. The corridor ends in a wall.' : 'The last section. The corridor ends in a wall.');
      }
    }
  } else { S.x += S.vx * dt; S.rate = -Infinity; }
  S.z += S.vz * dt;
  if (jumped) {
    S.z = sideOf() * Math.max(EDGE + .45, Math.min(WALL - .75, Math.abs(S.z)));
    S.walkSpeed = Infinity;
  } else {
    collide();
    // Measure after time scaling and collision, before the section wraps.
    S.walkSpeed = dt > 0 ? Math.hypot(S.x - x0, S.z - z0) / dt : 0;
    wrapX();
    if (S.undS && S.walkSpeed <= BOOK_SPEED) settle();
  }
  const r = S.x - SH, d = Math.abs(S.z) - WALL, g = ground(r, d);
  if (d < -WALK && S.floor.small() > 1) { S.mode = 'fall'; S.v = Math.max(0, -S.vy); S.fell = -Infinity; return; }
  const lvl = Math.floor((S.y + .5 - g) / H) * H + g;   // highest surface at or just above the feet
  if (S.air) { S.vy -= 9.81 * dt; S.y += S.vy * dt; if (S.vy <= 0 && S.y <= lvl) { S.y = lvl; S.air = false; S.vy = 0; } }
  else if (S.y - lvl > .5) { S.air = true; S.vy = 0; }
  else S.y += (lvl - S.y) * (1 - Math.exp(-dt * 18));
  if (S.y >= H - .001) { if (S.toTop > 0) { S.y -= H; moveFloor(1); } else S.y = H - .01; }
  if (S.y < -.001) { if (S.floor.small() > 1) { S.y += H; moveFloor(-1); } else { S.y = 0; S.air = false; } }
}
function jump() {
  if (S.mode !== 'walk' || S.air) return;
  const s = sideOf(), d = Math.abs(S.z) - EDGE, facing = -Math.cos(S.yaw) * -s, out = wish()[1] * -s;
  if (d < 1.3 && d > 0 && S.floor.small() > 1 && (facing > .2 || out > .2)) { startFall(s); return; }
  S.air = true; S.vy = 4.3;
}
function startFall(s = sideOf()) {
  if (S.floor.small() <= 1) { toast('You are already on the ground floor.'); return false; }
  if (S.E > 0) settle(); S.E = 0; setSlider(); S.mode = 'fall'; S.v = -3.6; S.vz = -s * 3.2; S.vx = 0; S.air = false; S.fell = -Infinity; S.vault = .55; if (Math.abs(S.z) > WALL - .3) S.z = s * (EDGE + 1); return true;
}

/* ───────────────────────────── falling ───────────────────────────── */
function fall(dt) {
  S.rateS = -Infinity;
  if (S.vault > 0) { S.vault -= dt; S.z += S.vz * dt; if (Math.abs(S.z) > EDGE - .3 && S.vault <= 0) S.vault = .05; }
  S.v += 9.81 * (1 - S.v * Math.abs(S.v) / (VT * VT)) * dt;
  const [wx, wz] = wish(); if (S.vault <= 0) { S.x += wx * 7 * dt; S.z = Math.max(-EDGE + .45, Math.min(EDGE - .45, S.z + wz * 7 * dt)); wrapX(); }
  if (S.col) { collapse(dt); return; }
  const v = Math.max(S.v, 0), L = lg(v + 1e-9) + S.E, step = L + lg(dt / H), R = S.floor.log(); S.rate = L;
  S.fell = ladd(S.fell, L + lg(dt));
  if (step < lg(.42)) { S.y -= (S.v < 0 ? S.v : v * 10 ** S.E) * dt; }
  else {
    if (step + lg(1.2 / dt) > R) { startCollapse(step + lg(4 / dt) > R && S.E > 60 ? 9 : 3); return; }
    S.y -= (.33 + .08 * Math.random()) * H; if (S.y < 0) S.y += H;       // what you see: a capped, wrapped scroll
    if (step < 9) { S.acc += 10 ** step; const n = Math.floor(S.acc); S.acc -= n; if (n) moveFloor(-n); }   // what is true: exact counting
    else { S.floor.addLog(step, -1); S.toTop = Infinity; const q = Math.max(0, (Math.floor(step) - 10) >> 2); if (q < S.und) S.floor.scramble(q, S.und); S.und = q; if (!q) rankBase = spine.spineRank(S.floor.a, S.section.a); }
    return;
  }
  while (S.y < 0) { if (S.floor.small() <= 1) { land(); return; } S.y += H; moveFloor(-1); }
  while (S.y >= H) { if (S.toTop <= 0) { S.y = H - .01; break; } S.y -= H; moveFloor(1); }
}
// Slowing from high speed to 120 mph: the storey number gives up its digits from the left.
function startCollapse(T) { S.floor.scramble(0, S.und); S.und = 0; S.acc = 0; S.col = { e0: S.floor.len - 1, t: 0, T }; }
function collapse(dt) {
  const c = S.col, p = Math.min(1, (c.t += dt) / c.T), q = p * p * (3 - 2 * p), e = Math.round(c.e0 + (2 - c.e0) * q);
  S.y -= .36 * H * Math.min(1, 1.4 - p); if (S.y < 0) S.y += H;
  if (p < 1) { if (e + 1 < S.floor.len) { S.floor.zeroFrom(e + 1); if (!S.floor.digit(e)) S.floor.setDigit(e, 1 + Math.floor(Math.random() * 9)); } S.rate = S.floor.log() + lg(H); S.fell = ladd(S.fell, S.rate); S.E = Math.max(0, S.rate - lg(VT)); setSlider(); return; }
  if (S.floor.len > 3 || S.floor.small() > 135) { S.floor.a.fill(0); S.floor.a[0] = 130; S.floor.t = 0; }
  S.col = null; S.E = 0; S.v = VT; setSlider(); settle();
}
function land() {
  S.y = 0; S.mode = 'walk'; S.air = false; S.vx = S.vz = 0; S.rate = -Infinity; const hard = S.v > 14; S.v = 0; settle();
  if (!hard) return; S.day++; S.tod = 6 * 3600; S.pitch = .9;
  fade('That was fatal. You wake on the ground floor at 06:00, unhurt.', 2600);
}
function grab() {
  if (S.mode !== 'fall' || S.vault > 0) return; const was = S.E > 0 || S.col; S.col = null; S.E = 0; setSlider(); if (was) settle();
  const s = Math.abs(S.z) > 2 ? sideOf() : -Math.cos(S.yaw) >= 0 ? 1 : -1; S.mode = 'grab'; S.grab = { t: 0, y: S.y, z: S.z, s, v: Math.min(S.v, 20) };
}
function grabbing(dt) { const g = S.grab; g.t = Math.min(1, g.t + dt / .9); const p = 1 - (1 - g.t) ** 3; S.y = g.y * (1 - p); S.z = g.z + (g.s * (EDGE + 1) - g.z) * p; S.rate = -Infinity; if (g.t >= 1) { S.mode = 'walk'; S.v = 0; S.vx = S.vz = 0; S.air = false; save(); } }

/* ── time-scale slider: 0–0.6 covers ×1 to ×10^70, 0.6–1 the remaining exponents ── */
const EMAX = floorLog + lg(H) - lg(VT) - lg(600);
const warpOf = s => s <= 0 ? 0 : s <= .6 ? 70 * (s / .6) ** 1.6 : 70 * (EMAX / 70) ** ((s - .6) / .4);
const slideOf = e => e <= 0 ? 0 : e <= 70 ? .6 * (e / 70) ** .625 : .6 + .4 * lg(e / 70) / lg(EMAX / 70);
const setSlider = () => { if (document.activeElement !== $('warp') || S.col || !S.E) $('warp').value = slideOf(S.E) * 1000; };
function setWarp(e) { if (S.col) return; const was = S.E; S.E = Math.max(0, Math.min(e, EMAX)); if (S.E < .02) S.E = 0; if (was > 0 && S.E === 0) settle(); }
const nudge = d => { setWarp(warpOf(Math.max(0, Math.min(1, slideOf(S.E) + d)))); $('warp').value = slideOf(S.E) * 1000; };

/* ───────────────────────────── aiming, opening, asking ───────────────────────────── */
const ray = new THREE.Raycaster();
function hasBook(slot, top, sectionOffset) {
  return !top || sectionOffset < 0 || (sectionOffset === 0 && slot < spine.lastSlots);
}
function pick(point) {
  hover = null; target = null; if (S.mode !== 'walk' || panel || floorMap.inspecting) return;
  ray.setFromCamera(point ?? (locked || touch.active ? { x: 0, y: 0 } : aim), camera); const o = ray.ray.origin, v = ray.ray.direction, s = sideOf(), dz = v.z * s, d0 = Math.abs(o.z) - WALL;
  if (d0 < 0 && dz > .01) {
    const t = -d0 / dz, x = o.x + v.x * t, y = o.y + v.y * t; if (y < 0 || y > H) return;
    const sr = Math.floor(x / LS), xs = x - sr * LS, r = xs - SH;
    if (sr > S.toEnd || sr < 0 && S.section.small() === 1) return;
    if (r < 0 && (t > 3 || S.walkSpeed > BOOK_SPEED + 1e-9)) return;
    if (r < 0) {
      const bay = Math.floor(xs / BAY), xb = xs - bay * BAY - UP, sh = Math.floor((y - BASE) / PITCH);
      const ys = y - BASE - sh * PITCH, pos = Math.floor(xb / BW);
      if (xb <= 0 || sh < 0 || sh >= SHELVES || ys <= IN || ys >= IN + .2413 || pos >= BOOKS) return;
      const slot = (s > 0 ? PER_SIDE : 0) + bay * PER_BAY + sh * BOOKS + pos;
      if (hasBook(slot, S.toTop === 0, sr - S.toTopEnd)) hover = { sr, bay, shelf: sh, pos, side: s, slot };
    }
    else if (!S.E && t < 3.2) target = r > 9.9 && r < 11.3 && y < 2.1 ? 'kiosk' : r > 7.8 && r < 9.4 && y > .2 && y < .65 ? 'slot' : null;
  } else if (!S.E && d0 > .2 && S.x - SH > 5.9 && S.x - SH < 12 && S.pitch < .1) target = 'bed';
}
const cache = new Map(), keyOf = h => `${epoch}|${S.floor.low8()}|${S.section.low8() + h.sr}|${h.slot}`;
function fetchBook(h) {
  const k = keyOf(h); if (cache.has(k)) return cache.get(k);
  const sec = S.section.clone(); if (h.sr) sec.add(h.sr); const p = ask({ op: 'read', floor: S.floor.a, section: sec.a, slot: h.slot }); cache.set(k, p);
  p.then(t => p.done = t); if (cache.size > 8) cache.delete(cache.keys().next().value); return p;
}
const toChars = (t, a, b) => { let s = ''; for (let i = a; i < b; i++) s += String.fromCharCode(t[i] + 32); return s; };
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const R = { t: null, page: 0, mark: null, last: null };
async function openBook(h, mark) {
  R.t = null; R.mark = mark || null; R.page = mark ? Math.floor(mark.at / 3200) : 0; show('reader');
  $('rwhere').textContent = placeText(h.slot); $('page').textContent = '\n'.repeat(19) + ' '.repeat(30) + 'Opening…'; $('rfoot').textContent = '';
  const t = await fetchBook(h); if (panel !== 'reader') return;
  if (!t) { $('page').textContent = 'That shelf position is empty.'; return; }
  R.t = R.last = t; drawPage();
  if (touch.active && mark) $('page').querySelector('mark')?.scrollIntoView({block:'center'});
}
function drawPage() {
  if (!R.t) return; R.page = Math.max(0, Math.min(pages - 1, R.page)); const o = R.page * 3200, L = []; const m = R.mark;
  for (let i = 0; i < 40; i++) { const a = o + i * 80, b = a + 80; if (m && m.at < b && m.at + m.len > a) { const p = Math.max(a, m.at), q = Math.min(b, m.at + m.len); L.push(esc(toChars(R.t, a, p)) + '<mark>' + esc(toChars(R.t, p, q)) + '</mark>' + esc(toChars(R.t, q, b))); } else L.push(esc(toChars(R.t, a, b))); }
  $('page').scrollTop = 0;
  $('page').innerHTML = L.join('\n'); $('pnum').value = R.page + 1; $('rfoot').style.setProperty('--p', (R.page + 1) / pages);
}
function placeText(slot) { const s = slot >= PER_SIDE ? 1 : 0, r = slot - s * PER_SIDE; return `Side ${s ? 'B' : 'A'}, bay ${Math.floor(r / PER_BAY) + 1}, shelf ${Math.floor(r % PER_BAY / BOOKS) + 1}, book ${r % BOOKS + 1}`; }
function interact() {
  if (hover) { openBook(hover); return; }
  if (target === 'kiosk') show('kiosk');
  if (target === 'slot') toast(R.last ? `The slot returns your last book. ${commas(bookChars)} characters checked; it is not the story of your life.` : 'You have no book to post yet.');
  if (target === 'bed') { S.day++; S.el = ladd(S.el, lg(28800)); S.tod = 6 * 3600; fade('You sleep. The lights come on at 06:00.', 1500); }
}

/* ───────────────────────────── finding a text ───────────────────────────── */
const FIX = { '‘': "'", '’': "'", '“': '"', '”': '"', '–': '-', '—': '-', '…': '...', '\u00a0': ' ', '\t': '    ', '•': '*' };
function toSymbols(text) {
  text = text.replace(/\r/g, '').normalize('NFC'); const out = []; let bad = 0, count = 0;
  for (let ch of text) {
    if (ch === '\n') {
      count += 80 - count % 80;
      if (count <= bookChars) while (out.length < count) out.push(0);
      continue;
    }
    ch = FIX[ch] ?? ch; if (ch.length === 1 && (ch < ' ' || ch > '~')) { const b = ch.normalize('NFD')[0]; ch = b >= ' ' && b <= '~' ? b : (bad++, '?'); } else if (ch.length > 1 && ch !== '...' && ch.trim()) { bad++; ch = '?'; }
    count += ch.length;
    if (count <= bookChars) for (const c of ch) out.push(c.charCodeAt(0) - 32);
  }
  if (count > bookChars) throw new Error(`Your text needs ${commas(count)} characters, but each book can only hold ${commas(bookChars)}. Shorten the text${pages < 410 ? ' or increase pages per book in Help' : ''}.`);
  return { sym: out, bad };
}
let found = null;
async function find() {
  const raw = $('q').value; if (!raw.trim()) { $('result').innerHTML = `<p>Type something first. Any text up to ${commas(bookChars)} characters has a place.</p>`; return; }
  $('go').disabled = true; $('result').innerHTML = '<p>Working out which shelf…</p>'; let place, note = '', mark = null;
  try {
    const addr = raw.length > 100 && raw.match(/^\s*floor=(\d+)\s+section=(\d+)\s+slot=(\d+)\s*$/);
    if (addr) {
      if (addr[1].length > ND || addr[2].length > Math.floor(sectionLog) + 1)
        throw new Error('That address is outside the building. Check your pages per book in Help.');
      place = { floor: Big.parse(addr[1], NLIMB), section: Big.parse(addr[2], NLIMB), slot: Math.min(+addr[3], 2 * PER_SIDE - 1) };
      if (ext && (place.floor.cmp(ext.floors) > 0 || place.section.cmp(ext.sections) > 0)) throw new Error('That address is outside the building.'); if (!place.floor.small() || !place.section.small()) throw new Error('Floors and sections start at 1.');
      if (ext && !hasBook(place.slot, place.floor.cmp(ext.floors) === 0, place.section.cmp(ext.topSections)))
        throw new Error('That shelf position is empty.');
    }
    else {
      const { sym, bad } = toSymbols(raw), pad = document.querySelector('input[name=pad]:checked').value, t = new Uint8Array(bookChars); let at = 0;
      if (pad !== 'spaces') for (let i = 0; i < t.length; i++) t[i] = Math.random() * 95; if (pad === 'inside') at = Math.floor(Math.random() * (t.length - sym.length + 1)); t.set(sym, at); mark = { at, len: sym.length };
      const r = await ask({ op: 'locate', text: t }); place = { floor: new Big(r.floor), section: new Big(r.section), slot: r.slot };
      const free = bookChars - sym.length; note = `<p>${sym.length < bookChars ? `${pow10(free * lg(95))} different books have this text in this exact spot. This is one of them.` : 'This is the only copy.'}${bad ? ` ${commas(bad)} character${bad > 1 ? 's' : ''} outside the 95 on the keyboard became “?”.` : ''}</p>`;
    }
    found = { ...place, mark }; $('result').innerHTML = '<div class="row"><button id="tele" class="primary">Teleport there</button><button id="copya">Copy full address</button></div>' + describe(place) + note;
    $('tele').onclick = () => teleport(found, true); $('copya').onclick = async () => { try { await navigator.clipboard.writeText(`floor=${found.floor}\nsection=${found.section}\nslot=${found.slot}`); toast('Address copied. Paste it into the search box to come back.'); } catch { toast('The browser blocked copying.'); } };
  } catch (e) { $('result').innerHTML = `<p>${esc(e.message)}</p>`; }
  $('go').disabled = false;
}
function describe(p) {
  const f = Big.diff(p.floor, S.floor), s = Big.diff(p.section, S.section), Lf = f.log(), Ls = s.log(), side = p.slot >= PER_SIDE ? 1 : -1, cross = side !== sideOf() && f.top() + s.top() >= 0 && side !== sideOf();
  let climb = Lf === -Infinity ? -Infinity : Lf + lg(f.sign > 0 ? 16 : 12), via = `${f.sign > 0 ? 'up' : 'down'}`;
  if (cross) climb = ladd(S.floor.log() + lg(12), p.floor.log() + lg(16));
  const along = Ls === -Infinity ? -Infinity : Ls + lg(LS / 1.4), T = ladd(ladd(climb, along), 0), Y = T - lg(YEAR), far = Y > 12;
  const lines = [];
  if (far) {
    lines.push(`That is ${pow10(Y - lg(AGE))} times the age of the universe. Dividing by the universe's whole history removed just 10 of the ${commas(Math.floor(Y) + 1)} digits.`,
      `Share the walk among every atom in the observable universe and each still has ${pow10(Y - 80)} years to go.`,
      `The number of years, written out in full, fills ${commas(Math.ceil((Math.floor(Y) + 1) / 3200))} pages. One book here has ${pages}.`,
...(cross || f.sign < 0 ? [`Jumping instead of taking the stairs down is ${Math.round(12 / (H / VT))} times faster. The total still has about ${commas(Math.floor(Y) - 1)} digits.`] : []));
  } else lines.push('Close enough to walk. That almost never happens.');
  return `<dl><dt>Floor</dt><dd class="num">${abbrev(p.floor)}</dd><dt>Section</dt><dd class="num">${abbrev(p.section)}</dd><dt>Place</dt><dd>${placeText(p.slot)}</dd>
  <dt>Floors away</dt><dd class="num">${f.small() === 0 ? 'none' : `${abbrev(f)} ${via}`}</dd><dt>Sections away</dt><dd class="num">${s.small() === 0 ? 'none' : `${abbrev(s)} ${s.sign > 0 ? 'on' : 'back'}`}</dd>
  <dt>On foot</dt><dd><b>${duration(T)}</b><br><small>16 s a floor up, 12 s down, 3.3 min a section, no sleep${cross ? '. It is on the other side, so the route goes down to floor 1, across, and back up' : ''}.</small></dd></dl><ul>${lines.map(x => `<li>${x}</li>`).join('')}</ul>`;
}
function teleportEdge(edge) {
  const vertical = edge === 'Top' || edge === 'Bottom';
  const first = () => Big.parse('1', NLIMB);
  teleport({
    floor: vertical ? (edge === 'Top' ? ext.floors : first()) : S.floor,
    section: vertical ? S.section : (edge === 'Start' ? first() : ext.sections),
    edge, side: sideOf(), x: S.x, yaw: S.yaw
  });
}
function teleport(p, open) {
  hide(); fade('', 420, () => {
    S.floor = p.floor.clone(); S.section = p.section.clone(); S.E = 0; S.col = null; S.mode = 'walk'; S.v = 0; S.vx = S.vz = 0; S.y = 0; S.air = false; S.und = S.undS = 0; setSlider();
    S.crouched = false; S.eye = EYE; S.walkSpeed = 0; S.vy = 0; S.rate = S.rateS = -Infinity;
    aim.x = aim.y = 0; slowWalkUntil = 0;
    if (p.edge) {
      // Always land on the walkway, even when leaving a room or a fall.
      S.z = p.side * (WALL - WALK / 2);
      S.x = p.edge === 'Start' ? .8 : p.edge === 'End' ? LS - .8 : p.x;
      S.yaw = p.edge === 'Start' ? -Math.PI / 2 : p.edge === 'End' ? Math.PI / 2 : p.yaw;
      S.pitch = 0;
      settle();
      return;
    }
    const s = p.slot >= PER_SIDE ? 1 : -1, r = p.slot - (s > 0 ? PER_SIDE : 0), bay = Math.floor(r / PER_BAY), sh = Math.floor(r % PER_BAY / BOOKS), pos = r % BOOKS;
    S.x = bay * BAY + UP + (pos + .5) * BW; S.z = s * (WALL - 1.05); S.yaw = s > 0 ? Math.PI : 0; S.pitch = Math.atan2(BASE + (sh + .55) * PITCH - EYE, 1.05); settle();
    if (open) setTimeout(() => openBook({ sr: 0, slot: p.slot }, p.mark), 900);
  });
}

/* ───────────────────────────── numbers on screen ───────────────────────────── */
// Shows the head, the tail and, at speed, the stretch of digits that is actually turning over.
function abbrev(b, act = -1) {
  const n = b.len, grp = s => s; if (n <= 24) return b.str(n - 1, 0).replace(/\B(?=(\d{3})+$)/g, ',');
  const w = [[n - 1, n - 8]]; if (act > 14) w.push([Math.min(act + 5, n - 1), Math.max(act - 5, 0)]); w.push([8, 0]);
  const m = [w[0]]; for (const x of w.slice(1)) { const l = m[m.length - 1]; if (x[0] >= l[1] - 7) l[1] = Math.min(l[1], x[1]); else m.push(x); }
  let h = '', prev = null;
  for (const [hi, lo] of m) {
    if (prev !== null) h += `<i>${commas(prev - hi - 1)} digits</i>`; let s = '', cls = null;
    for (let p = hi; p >= lo; p--) { const c = act >= 0 && p < act - 1 ? 'z' : act >= 0 && p <= act + 1 ? 'a' : ''; if (c !== cls) { if (cls !== null) s += '</span>'; s += `<span class="${c}">`; cls = c; } s += c === 'z' ? Math.floor(Math.random() * 10) : b.digit(p); }
    h += s + '</span>'; prev = lo;
  } return h;
}
const THINGS = [['the height of the Empire State Building', 443], ['the width of the English Channel', 33300], ['the length of the Nile', 6.65e6], ['the Earth', 1.274e7], ['the gap between the Earth and the Moon', 3.844e8], ['the gap between the Earth and the Sun', 1.496e11], ['the whole solar system', 9e12], ['a light-year', LY], ['the Milky Way', 9.5e20], ['the gap to Andromeda', 2.4e22], ['the observable universe', UNI]];
const FACTS = [
  () => `Walking past this floor's whole number on the wall takes ${commas(LOOP * LS / 1000)} km and about ${duration(lg(LOOP * LS / 1.7))}. Then it starts again.`,
  () => `Your floor number alone would fill ${commas(Math.ceil(S.floor.len / 3200))} ${S.floor.len <= 3200 ? "page" : "pages"} of a ${pages}-page book.`,
  () => `The observable universe has about 10<sup>80</sup> atoms. The number of books here has ${commas(Math.floor(2 * halfLog) + 1)} digits.`,
  () => `If you jumped now and fell at 120 mph, you would land in ${duration(S.floor.log() + lg(H / VT))}.`,
  () => `A full section holds ${commas(2 * PER_SIDE)} books across both sides. Skimming each for ten seconds takes 12½ days.`,
  () => `The library is as wide as it is tall: about ${pow10(floorLog + lg(H / LY))} light-years.`,
  () => `Pick a book at random every second since the Big Bang and your odds of finding one particular page improve by 17 digits out of ${commas(3200 * lg(95))}.`];
function perspective() {
  if (S.mode === 'fall' && !S.col && S.E > 0) {
    const L = S.rate, left = S.floor.log() + lg(H) - L, k = lg(UNI / PLANCK);
    if (L > k + 1) return `Crossing the observable universe once per Planck time is ${pow10(k)} m/s. You are going ${pow10(L - k)} times faster. Ground floor in ${duration(left)}.`;
    let t = THINGS[0]; for (const x of THINGS) if (lg(x[1]) <= L) t = x; const q = L - lg(t[1]);
    return `${q > -0.05 ? `You fall past ${t[0]} ${q < .1 ? 'once' : words(q) + ' times'} every second.` : 'Still a human sort of speed.'} At this rate the ground is ${duration(left)} away.`;
  }
  if (S.col) return 'Braking. The floor number is losing digits from the left. When three are left you will be back at 120 mph.';
  if (S.mode === 'fall') return `Falling in real time, about ${Math.max(0, S.v / H).toFixed(0)} floors a second. At this rate the ground is ${duration(S.floor.log() + lg(H / Math.max(S.v, 1)))} away. Drag the time scale up.`;
  if (S.rate > 1) return `Walking with time sped up: ${speed(S.rate)} along the shelves.`;
  if (S.floor.small() === 1) return 'To reach the other side, use the ground floor or dive across the chasm.';
  return FACTS[Math.floor(performance.now() / 14000) % FACTS.length]();
}
const setH = (id, h) => { const e = $(id); if (e._h !== h) e.innerHTML = e._h = h; };
// Use the same leading base-10,000 limbs for both numbers. This keeps
// the ratio in range even when the coordinates have millions of digits.
function positionPercent(position, last) {
  const top = last.top(), low = Math.max(0, top - 3);
  let n = 0, d = 0;
  for (let i = top; i >= low; i--) {
    n = n * 10000 + position.a[i];
    d = d * 10000 + last.a[i];
  }
  // Coordinates start at 1. At larger scales the unit is below display precision.
  if (low === 0) { n--; d--; }
  return (100 * n / d).toFixed(3) + '%';
}
let hudT = 0, slowT = 0, clockT = -1;
const floorMap = createFloorMap();
function hud(now, dt) {
  floorMap.update(dt, now - hudT >= 45);
  if (now - hudT < 45) return; hudT = now; const fast = S.mode === 'fall' && S.rate > 3 || S.col;
  setH('side', sideOf() < 0 ? 'Side A' : 'Side B');
  setH('floor', abbrev(S.floor, fast ? Math.floor(S.rate - lg(H)) : -1)); setH('section', abbrev(S.section, S.rateS > 1 ? Math.floor(S.rateS) : -1));
  if (ext) {
    setH('upPct', positionPercent(S.floor, ext.floors));
    setH('endPct', positionPercent(S.section, ext.sections));
  }
  if (tour) return;
  setH('speed', S.mode === 'fall' ? speed(S.rate) : S.rate > -9 ? speed(S.rate) : 'on foot'); setH('scale', S.E ? `× ${S.E < 4 ? commas(10 ** S.E) : pow10(S.E)}` : 'real time');
  setH('fellrow', S.fell > -9 && S.mode !== 'walk' ? `Fallen ${distance(S.fell)}` : '');
  const lk = hover && cache.get(keyOf(hover));
  const first = hover && (lk?.done ? toChars(lk.done, 0, 22)
    : toChars(spine.preview(rankBase, hover.sr * spine.slots + hover.slot), 0, 8));
  setH('hint', panel ? '' : S.mode === 'fall' ? (S.vault > 0 ? '' : '<b>F</b> catch a railing') : hover ? `${placeText(hover.slot)}${first ? `<br><code>${esc(first)}</code>` : ''}<br><b>E</b> open` : target === 'kiosk' ? '<b>E</b> order something' : target === 'slot' ? '<b>E</b> post your last book' : target === 'bed' ? '<b>E</b> sleep until 06:00' : S.mode === 'walk' && !S.air && Math.abs(S.z) - EDGE < 1.1 && S.floor.small() > 1 && Math.cos(S.yaw) * sideOf() > .2 ? '<b>Space</b> jump over the railing' : '');
  if (now - slowT > 400) { slowT = now; setH('persp', perspective()); const h = Math.floor(S.tod / 3600), m = Math.floor(S.tod % 3600 / 60); setH('clock', S.E > 2 && S.rate > 2 ? '--:--' : `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`); setH('stay', duration(S.el)); }
  if (Math.floor(S.tod) !== clockT && S.mode !== 'fall') { clockT = Math.floor(S.tod); const y = S.el - lg(YEAR); U.uSigns.value.clock(S.tod, 'YEARS HERE', y < 9 ? commas(Math.floor(10 ** y)) : `10^${commas(Math.floor(y))}`); }
}

/* ───────────────────────────── panels, input ───────────────────────────── */
let toastT; function toast(t) { $('toast').textContent = t; $('toast').className = 'on'; clearTimeout(toastT); toastT = setTimeout(() => $('toast').className = '', 5200); }
function fade(text, ms, mid) { $('fadet').textContent = text; $('fade').className = 'on'; setTimeout(() => { mid && mid(); if (S.pitch > .8) S.pitch = 0; setTimeout(() => $('fade').className = '', text ? ms : 60); }, 380); }
function show(p) { touch.reset(); hide(true); panel = p; $(p).hidden = false; document.body.classList.add('paneled'); if (document.pointerLockElement) document.exitPointerLock(); for (const k in keys) keys[k] = false; const f = { find: 'q', kiosk: 'order', help: 'helpClose', reader: 'rnext' }[p]; $(f)?.focus({ preventScroll: true }); }
function hide(quiet) { if (!panel) return; $(panel).hidden = true; const was = panel; panel = null; document.body.classList.remove('paneled'); if (!quiet) { document.activeElement?.blur(); if (was === 'help') begin(); lock(); } }
function lock() { if (touch.active || noLock) return; try { const p = canvas.requestPointerLock(); p?.catch?.(() => { }); } catch { noLock = true; } }
function begin() { if (started) return; started = true; sound(); save(); }
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; document.body.classList.toggle('locked', locked); });
let lockFails = 0; document.addEventListener('pointerlockerror', () => { if (++lockFails > 1) noLock = true; });
let drag = null;
const touch = createTouchControls();
canvas.addEventListener('pointerdown', e => { if (touch.active) return; if (panel) { hide(); return; } drag = { x: e.clientX, y: e.clientY, m: 0 }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointerup', () => { const d = drag; drag = null; if (!d || d.m > 5) return; if (locked) { if (hover || target) interact(); else if (S.mode === 'fall') grab(); } else if (noLock && (hover || target)) interact(); else lock(); });
addEventListener('pointermove', e => {
  if (tour || touch.active) return;
  aim.x = e.clientX / innerWidth * 2 - 1; aim.y = 1 - e.clientY / innerHeight * 2; if (panel) return; const k = locked ? .0021 : drag ? -.0034 : 0; if (drag) drag.m += Math.abs(e.movementX) + Math.abs(e.movementY); if (!k) return;
  S.yaw -= e.movementX * k; S.pitch = Math.max(-1.55, Math.min(1.55, S.pitch - e.movementY * k));
});
canvas.addEventListener('wheel', e => { e.preventDefault(); nudge(-Math.sign(e.deltaY) * .012); }, { passive: false });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('keydown', e => {
  if (tour) {
    if (e.code === 'Escape') { e.preventDefault(); if (tour.phase !== 'landed' || tour.bookError) closeTour(); }
    else if (e.code === 'Tab') {
      e.preventDefault();
      const controls = [$('tourClose'), $('tourNext'), $('tourBook')].filter(b => !b.hidden && !b.disabled);
      if (!controls.length) return;
      const i = controls.indexOf(document.activeElement);
      controls[(i + (e.shiftKey ? -1 : 1) + controls.length) % controls.length].focus();
    } else if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      if (!e.repeat && tour.phase === 'landed') readFallBook();
      else if (!e.repeat && document.activeElement === $('tourClose')) closeTour();
      else if (!e.repeat && !$('tourNext').disabled) tourPress();
    }
    return;
  }
  const typing = /TEXTAREA|INPUT/.test(e.target.tagName) && e.target.type !== 'range';
  if (e.code === 'Escape') { if (panel) { e.preventDefault(); hide(); } return; }
  if (typing) { if (e.code === 'Enter' && e.target.id === 'q' && (e.metaKey || e.ctrlKey)) find(); return; }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (panel === 'reader') { const d = { ArrowRight: 1, ArrowLeft: -1, PageDown: 10, PageUp: -10 }[e.code]; if (d) { R.page += d; drawPage(); e.preventDefault(); } if (e.code === 'KeyE') hide(); return; }
  if (panel) return;
  if (e.target.type === 'range' && /Arrow|Space/.test(e.code)) e.target.blur();
  if (/Arrow|Space|Slash|Tab/.test(e.code) && !(e.code === 'Tab' && !locked) && !(e.code === 'Space' && e.target.tagName === 'BUTTON')) e.preventDefault();
  keys[e.code] = true; if (e.repeat && !/Bracket/.test(e.code)) return;
  if (e.code === 'KeyC' && S.mode === 'walk' && !S.air) S.crouched = !S.crouched;
  if (e.code === 'Space' && e.target.tagName !== 'BUTTON') jump(); if (e.code === 'KeyE') interact(); if (e.code === 'KeyF') grab(); if (e.code === 'Slash') show('find'); if (e.code === 'KeyH') show('help');
  if (e.code === 'BracketRight') nudge(.012); if (e.code === 'BracketLeft') nudge(-.012); if (e.code === 'KeyM') { muted = !muted; toast(muted ? 'Sound off' : 'Sound on'); }
  if (e.code === 'KeyL') { const day = S.tod >= 21600 && S.tod < 79200; S.tod = day ? 79200 : 21600; toast(day ? '22:00. Lights out.' : '06:00. Lights on.'); }
});
$('warp').addEventListener('input', e => { setWarp(warpOf(e.target.value / 1000)); if (S.mode === 'walk' && S.E > 0) toast('Time is sped up. Walk along the shelves, or jump the railing.'); });
$('warp').addEventListener('change', e => e.target.blur());
$('findb').onclick = () => show('find'); $('helpb').onclick = () => show('help'); $('go').onclick = find;
$('diveb').onclick = () => { touch.reset(); startTour(); };
$('tourClose').onclick = closeTour;
$('tourNext').onclick = tourPress;
$('tourBook').onclick = readFallBook;
document.addEventListener('visibilitychange', () => { if (tour) tour.last = performance.now(); });
$('rand').onclick = () => { const f = randomCoordinate(floorLog), s = randomCoordinate(sectionLog); found = { floor: f, section: s, slot: Math.floor(Math.random() * 2 * PER_SIDE) }; $('result').innerHTML = '<div class="row"><button id="tele" class="primary">Teleport there</button></div>' + describe(found); $('tele').onclick = () => teleport(found, true); };
$('rprev').onclick = () => { R.page--; drawPage(); }; $('rnext').onclick = () => { R.page++; drawPage(); }; $('pnum').onchange = e => { R.page = (parseInt(e.target.value) || 1) - 1; drawPage(); };
document.querySelectorAll('.close').forEach(b => b.onclick = () => hide());
$('kform').onsubmit = e => { e.preventDefault(); const o = $('order').value.trim(); if (!o) return; hide(); toast(`The tray slides out: ${o}. It is exactly what you wanted.`); $('order').value = ''; };

/* ── wind ── */
let wind, muted = false;
function sound() { try { const c = new AudioContext(), b = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { l = l * .97 + (Math.random() * 2 - 1) * .1; d[i] = l; } const s = c.createBufferSource(); s.buffer = b; s.loop = true; const q = c.createBiquadFilter(); q.type = 'bandpass'; q.Q.value = .5; const g = c.createGain(); g.gain.value = 0; s.connect(q).connect(g).connect(c.destination); s.start(); wind = { c, q, g }; } catch { } }

/* ───────────────────────────── frame ───────────────────────────── */
const dust = makeTourDust();
let last = performance.now(), hoverT = 0, hoverK = '', bob = 0, saveT = 0, slowFrames = 0;
function frame(now) {
  const real = Math.min((now - last) / 1000, .1), dt = Math.min(real, .05); last = now;
  if (touch.active && !tour && !panel) touch.turn(dt);
  if (tour) tickTour(now);
  else if (S.mode === 'walk') walk(dt, now); else if (S.mode === 'fall') fall(dt); else grabbing(dt);
  const moving = S.rate > 1 && S.E > 0; S.el = ladd(S.el, lg(dt + 1e-9) + (moving ? S.E : 0)); if (!moving || S.E < 2) { S.tod += dt * (moving ? 10 ** S.E : 1); if (S.tod >= 86400) { S.tod -= 86400; S.day++; } }
  const on = (S.tod >= 21600 && S.tod < 79200) || moving && S.E > 2; S.light += ((on ? 1 : .035) - S.light) * (1 - Math.exp(-dt * 5)); U.uLight.value = S.light;

  // camera and chunk anchors
  const sp = Math.hypot(S.vx, S.vz); if (S.mode === 'walk' && !S.air && !reduced) bob += dt * sp * 3.4; const shake = S.mode === 'fall' && !reduced ? Math.min(1, Math.max(0, S.v) / VT) * .012 : 0;
  if (S.mode !== 'walk' || S.air) S.crouched = false;
  const targetEye = S.crouched ? CROUCH_EYE : EYE;
  S.eye += (targetEye - S.eye) * (reduced ? 1 : 1 - Math.exp(-15 * dt));
  camera.position.set(S.x, S.y + S.eye + Math.sin(bob * 2) * .018 * Math.min(1, sp), S.z); camera.rotation.set(S.pitch + (Math.random() - .5) * shake, S.yaw + (Math.random() - .5) * shake, 0);
  const fov = tour && !reduced && tour.phase !== 'landed' ? 70 + 15 * Math.min(1, tour.age / 10) + 8 * tour.pulse : 70 + (S.mode === 'fall' ? 12 * Math.min(1, Math.max(0, S.v) / VT) + (S.E > 0 ? 10 : 0) : 20 * U.uWarp.value); if (Math.abs(fov - camera.fov) > .05) { camera.fov += (fov - camera.fov) * .08; camera.updateProjectionMatrix(); } camera.updateMatrixWorld();
  const fs = S.floor.small(), ss = S.section.small();
  updateSpines();
  U.uFloorLow.value = S.floor.low8(); U.uSecLow.value = S.section.low8(); U.uI.value.set(Math.max(-9e6, 1 - fs), Math.min(9e6, S.toTop)); U.uX.value.set(Math.max(-9e6, (1 - ss) * LS), Math.min(9e6, (S.toEnd + 1) * LS)); U.uTime.value = now / 1000; U.uSecRel.value = Math.floor(S.x / LS + .5 - SH / LS);
  world.ground.visible = fs < KF + 9; world.ground.position.set(S.x, (1 - fs) * H - .012, 0); world.roof.visible = S.toTop < KF + 9; world.roof.position.set(S.x, (S.toTop + 1) * H - .02, 0);
  world.endA.visible = ss < 9; world.endA.position.set((1 - ss) * LS, S.y, 0); world.endB.visible = S.toEnd < 9; world.endB.position.set((S.toEnd + 1) * LS, S.y, 0);
  // Ease the smear in log space. Up to 4 m the picture-wide pass does it all and surfaces only soften by one
  // sample step; past that, at about 800 mph, rest areas are unreadable and the wall shader takes over the rest.
  const bt = S.mode === 'walk' ? S.blur || 0 : 0, lb = Math.log((S.smear || 0) + .01), B = S.smear = Math.max(0, Math.exp(lb + (Math.log(bt + .01) - lb) * (1 - Math.exp(-dt * 8))) - .01);
  U.uSmear.value = Math.min(B, 4); U.uBlurX.value = B < .002 ? 0 : B <= 4 ? B / 16 : B - 3.75; world.posts.material.depthWrite = B < .02;
  const side = S.mode === 'walk' && S.blur > 0 ? S.rate : -Infinity, wt = Math.max(0, Math.min(1, (side - 2.3) / 3)); U.uWarp.value += (wt - U.uWarp.value) * (1 - Math.exp(-dt * 7)); if (U.uWarp.value < .002) U.uWarp.value = 0;
  U.uFlowX.value += dt * Math.sign(S.vx) * (reduced ? 1 : 6 + 16 * wt);
  const fl = S.mode === 'fall' ? S.rate - lg(VT) : -9, st = tour?.phase === 'ramp' ? .12 + .88 * Math.max(0, fl) : fl > .02 ? Math.min(1, .25 + fl * 1.1) : fl > -.2 ? .12 : 0; U.uStreak.value += (st - U.uStreak.value) * .12; world.streak.visible = U.uStreak.value > .01; U.uFlow.value = (U.uFlow.value + dt * (reduced ? .15 : 1.6 + Math.min(4, Math.max(0, fl) * .2))) % 4096; const hl = S.mode === 'fall' ? fl : side - lg(VT); if (hl > -9) U.uHue.value = Math.max(0, hl < 70 ? hl / 60 : 1 + lg(hl / 70) / 4.27);

  if (!tour) pick();
  if (touch.active && !tour && !panel) touch.updateAction();
  if (hover) slowWalkUntil = now + 220;
  const k = hover ? keyOf(hover) : ''; if (k !== hoverK) { hoverK = k; hoverT = now; } else if (hover && now - hoverT > 260 && !cache.has(k) && !jobs.size) fetchBook(hover);
  if (hover) { U.uHovA.value.set(0, hover.side, hover.sr); U.uHovB.value.set(hover.bay, hover.shelf, hover.pos); } else U.uHovA.value.x = 9999;
  dust.visible = !!tour && tour.phase !== 'landed' && !reduced;
  if (dust.visible) {
    const u = dust.material.uniforms;
    u.travel.value = tour.dust; u.burst.value = tour.pulse;
    u.power.value = tour.phase === 'freefall' ? Math.max(0, 1 - (finalDrop - tour.remaining) * 2) : Math.min(1, tour.n / 24);
  }
  draw(scene, camera, U.uSmear.value); hud(now, dt);
  if (wind) { const w = muted ? 0 : S.mode === 'fall' ? Math.max(0, S.v) / VT : U.uWarp.value * .7; wind.g.gain.setTargetAtTime(w * .5 + (muted ? 0 : .012), wind.c.currentTime, .15); wind.q.frequency.setTargetAtTime(180 + 700 * w + Math.min(900, Math.max(0, fl) * 8), wind.c.currentTime, .2); }
  if (now - saveT > 20000) { saveT = now; save(); }
  if (real > .034 && !document.hidden) { if (++slowFrames > 50 && quality > .8) { quality = Math.max(.8, quality * .8); slowFrames = 0; resize(); } } else slowFrames = Math.max(0, slowFrames - .5);
}
addEventListener('pagehide', save);

const kept = await load();
if (kept && kept.f.length === NLIMB) { S.floor = new Big(kept.f); S.section = new Big(kept.s); S.x = kept.x; S.z = Math.sign(kept.z || 1) * Math.max(EDGE + 1, Math.min(Math.abs(kept.z), WALL - .5)); S.yaw = kept.yaw; S.el = kept.el; S.tod = kept.tod; S.day = kept.day; }
settle();
const helpKey = 'exhaustive-library.helpSeen';
let firstVisit = true;
try {
  firstVisit = !localStorage.getItem(helpKey);
  if (firstVisit) localStorage.setItem(helpKey, '1');
} catch { /* Keep help available if browser storage is disabled. */ }
if (firstVisit) show('help');
else {
  // Audio needs a user gesture even when there's no welcome panel.
  addEventListener('pointerdown', begin, { once: true });
  addEventListener('keydown', begin, { once: true });
}
renderer.setAnimationLoop(frame);
ask({ op: 'extent' }).then(e => { ext = { floors: new Big(e.floors), sections: new Big(e.sections), topSections: new Big(e.topSections) }; settle();
  $('diveb').disabled = false;
  for (const button of $('jumps').querySelectorAll('button')) {
    button.disabled = false;
    button.onclick = () => { button.blur(); begin(); teleportEdge(button.textContent); };
  }
  document.body.dataset.ready = 1;
});
globalThis.library = { S, U, find, teleport, startFall, setWarp, grab, openBook, show, hide, pick, Big, frame, get hover() { return hover; }, get ext() { return ext; }, get found() { return found; }, renderer };
