/* ───────────────────────────────────────────────────────────────────────────
   ENGINE: runs inside a Web Worker (and in Node for tests).

   At maximum size a book is 410 pages × 40 lines × 80 chars = 1,312,000 symbols over 95
   printable ASCII characters, so there are 95^1,312,000 of them.

     text  ──Feistel shuffle──▶  hi | lo      (each 656,000 base-95 digits)
     hi = floor₀·38   + a                     floor   = floor₀ + 1
     lo = section₀·2856 + b                   section = section₀ + 1
     slot = a·2856 + b   (0 … 108,527)        side / bay / shelf / position

   38 × 2856 = 108,528 = 2 sides × 119 bays × 8 shelves × 57 books, so the map
   text ⇄ place is exactly one-to-one: nothing is stored, nothing collides.

   Decimal numbers are little-endian Uint16 limbs in base 10,000. Everything is
   done with a floating-point FFT rather than BigInt, because Safari caps
   BigInt at about a million bits and we need 4.3 million.
   ─────────────────────────────────────────────────────────────────────────── */
function makeEngine(pages = 410) {
  if (!Number.isInteger(pages) || pages < 1 || pages > 410) throw new RangeError('Choose 1 to 410 pages.');
  const CHARS = pages * 3200, HALF = CHARS / 2, A = 38, B = 2856;
  const DEC = 10000, B95 = 9025;                 // limb bases: 10^4 and 95^2
  const N95 = HALF / 2;                          // base-9025 limbs per half
  const NDEC = Math.ceil(HALF * Math.log10(95) / 4) + 1;   // decimal limbs per half

  /* ── complex FFT: DIF forward / DIT inverse, no bit reversal needed ── */
  let twN = 0, C = null, S = null;
  function twiddles(n) {
    if (n <= twN) return;
    C = new Float64Array(n); S = new Float64Array(n);
    for (let h = 1; h < n; h <<= 1)
      for (let j = 0; j < h; j++) { const t = -Math.PI * j / h; C[h + j] = Math.cos(t); S[h + j] = Math.sin(t); }
    twN = n;
  }
  function fwd(re, im, n) {
    for (let h = n >> 1; h >= 1; h >>= 1)
      for (let i = 0; i < n; i += h << 1)
        for (let j = 0, a = i, b = i + h; j < h; j++, a++, b++) {
          const ur = re[a], ui = im[a], vr = re[b], vi = im[b], c = C[h + j], s = S[h + j];
          re[a] = ur + vr; im[a] = ui + vi;
          const xr = ur - vr, xi = ui - vi;
          re[b] = xr * c - xi * s; im[b] = xr * s + xi * c;
        }
  }
  function inv(re, im, n) {
    for (let h = 1; h < n; h <<= 1)
      for (let i = 0; i < n; i += h << 1)
        for (let j = 0, a = i, b = i + h; j < h; j++, a++, b++) {
          const c = C[h + j], s = -S[h + j], vr = re[b], vi = im[b];
          const xr = vr * c - vi * s, xi = vr * s + vi * c, ur = re[a], ui = im[a];
          re[a] = ur + xr; im[a] = ui + xi; re[b] = ur - xr; im[b] = ui - xi;
        }
  }
  const pow2 = n => { let p = 1; while (p < n) p <<= 1; return p; };

  /* ── radix conversion by divide and conquer ──
     Evaluates the input digits as a polynomial in the output base. Only ever
     multiplies; the reverse direction is the same routine with bases swapped.
     Two numbers ride through at once as the real and imaginary parts. */
  const LEVELS = 11, plans = {};
  let maxErr = 0;
  function plan(bin, bout, nIn) {
    const key = bin + '>' + bout;
    if (plans[key]) return plans[key];
    const leaf = Math.ceil(nIn / (1 << LEVELS)), ratio = Math.log(bin) / Math.log(bout);
    const size = []; for (let j = 0; j <= LEVELS; j++) size[j] = Math.ceil(leaf * (1 << j) * ratio + 1e-6) + 1;
    // pw[0] = bin^leaf
    let p = new Float64Array(size[0]); p[0] = 1;
    for (let i = 0; i < leaf; i++) {
      let c = 0;
      for (let k = 0; k < p.length; k++) { const v = p[k] * bin + c; c = Math.floor(v / bout); p[k] = v - c * bout; }
    }
    const f = [];
    for (let j = 0; j < LEVELS; j++) {
      const n = pow2(2 * size[j]); twiddles(n);
      const re = new Float64Array(n), im = new Float64Array(n);
      re.set(p); fwd(re, im, n);
      f[j] = { n, re, im };
      if (j < LEVELS - 1) {
        const r2 = new Float64Array(n), i2 = new Float64Array(n);
        for (let k = 0; k < n; k++) { r2[k] = re[k] * re[k] - im[k] * im[k]; i2[k] = 2 * re[k] * im[k]; }
        inv(r2, i2, n);
        p = new Float64Array(size[j + 1]);
        carry(r2, n, null, 0, p, 0, size[j + 1], bout, 0);
      }
    }
    return plans[key] = { leaf, size, f };
  }
  // out[oo..oo+len) = round(prod/n) + add[ao..], carried in base b
  function carry(prod, n, add, ao, out, oo, len, b, addLen) {
    const s = 1 / n; let c = 0;
    for (let k = 0; k < len; k++) {
      let v = 0;
      if (k < n) { const x = prod[k] * s; v = Math.round(x); if ((k & 1023) === 0) { const e = Math.abs(x - v); if (e > maxErr) maxErr = e; } }
      v += c; if (k < addLen) v += add[ao + k];
      c = Math.floor(v / b); out[oo + k] = v - c * b;
    }
  }
  function convertPair(X, Y, bin, bout) {
    const nIn = X.length, { leaf, size, f } = plan(bin, bout, nIn);
    let blocks = 1 << LEVELS, m = size[0];
    let cx = new Float64Array(blocks * m), cy = new Float64Array(blocks * m);
    for (let b = 0; b < blocks; b++) for (const [src, dst] of [[X, cx], [Y, cy]]) {
      const o = b * m; let len = 0;
      for (let i = Math.min(nIn, (b + 1) * leaf) - 1; i >= b * leaf; i--) {
        let c = src[i];
        for (let k = 0; k < len; k++) { const v = dst[o + k] * bin + c; c = Math.floor(v / bout); dst[o + k] = v - c * bout; }
        while (c > 0) { const q = Math.floor(c / bout); dst[o + len++] = c - q * bout; c = q; }
      }
    }
    for (let j = 0; j < LEVELS; j++) {
      const { n, re: pr, im: pi } = f[j], m2 = size[j + 1], nb = blocks >> 1;
      const nx = new Float64Array(nb * m2), ny = new Float64Array(nb * m2);
      const re = new Float64Array(n), im = new Float64Array(n);
      for (let b = 0; b < nb; b++) {
        const lo = 2 * b * m, hi = lo + m;
        re.fill(0); im.fill(0);
        re.set(cx.subarray(hi, hi + m)); im.set(cy.subarray(hi, hi + m));
        fwd(re, im, n);
        for (let k = 0; k < n; k++) { const r = re[k], i = im[k]; re[k] = r * pr[k] - i * pi[k]; im[k] = r * pi[k] + i * pr[k]; }
        inv(re, im, n);
        carry(re, n, cx, lo, nx, b * m2, m2, bout, m);
        carry(im, n, cy, lo, ny, b * m2, m2, bout, m);
      }
      cx = nx; cy = ny; m = m2; blocks = nb;
    }
    return [cx, cy];
  }

  /* ── small-number helpers on limb arrays ── */
  function divSmall(x, d, b) { let r = 0; for (let i = x.length - 1; i >= 0; i--) { const v = r * b + x[i], q = Math.floor(v / d); x[i] = q; r = v - q * d; } return r; }
  function mulAddSmall(x, m, a, b) { let c = a; for (let i = 0; i < x.length; i++) { const v = x[i] * m + c; c = Math.floor(v / b); x[i] = v - c * b; } return c; }
  function addSmall(x, a, b) { for (let i = 0; a && i < x.length; i++) { let v = x[i] + a; a = Math.floor(v / b); x[i] = v - a * b; } }

  /* ── the reversible shuffle: a 6-round Feistel network over Z95 ──
     Each round hashes one half into a 128-bit seed and adds the resulting
     keystream to the other half. Change one letter and every digit moves. */
  function keystream(half, round, fn) {
    let a = 0x9E3779B9 ^ round, b = 0x243F6A88, c = 0xB7E15162, d = 0xDEADBEEF ^ (round * 0x01000193);
    for (let i = 0; i < HALF; i += 4) {
      const w = half[i] | half[i + 1] << 8 | half[i + 2] << 16 | half[i + 3] << 24;
      a = Math.imul(a ^ w, 597399067); a = a << 13 | a >>> 19; a = a + b | 0;
      b = Math.imul(b ^ w, 2869860233); b = b << 15 | b >>> 17; b = b + c | 0;
      c = Math.imul(c ^ w, 951274213); c = c << 17 | c >>> 15; c = c + d | 0;
      d = Math.imul(d ^ w, 2716044179); d = d << 19 | d >>> 13; d = d + a | 0;
    }
    const next = () => { const t = (a + b | 0) + d | 0; d = d + 1 | 0; a = b ^ b >>> 9; b = c + (c << 3) | 0; c = c << 21 | c >>> 11; c = c + t | 0; return t >>> 0; };
    for (let i = 0; i < 16; i++) next();
    for (let i = 0; i < HALF; i += 4) {
      let r = next();
      for (let k = 0; k < 4; k++) { const q = Math.floor(r / 95); fn(i + k, r - q * 95); r = q; }
    }
  }
  const ROUNDS = 6;
  function shuffle(t) {
    const L = t.subarray(0, HALF), R = t.subarray(HALF);
    for (let r = 0; r < ROUNDS; r++) { const [x, y] = r & 1 ? [L, R] : [R, L]; keystream(x, r, (i, k) => { const v = y[i] + k; y[i] = v >= 95 ? v - 95 : v; }); }
  }
  function unshuffle(t) {
    const L = t.subarray(0, HALF), R = t.subarray(HALF);
    for (let r = ROUNDS - 1; r >= 0; r--) { const [x, y] = r & 1 ? [L, R] : [R, L]; keystream(x, r, (i, k) => { const v = y[i] - k; y[i] = v < 0 ? v + 95 : v; }); }
  }

  // symbols (most significant first) ⇄ base-9025 limbs (least significant first)
  const pack = (t, o) => { const x = new Float64Array(N95); for (let i = 0; i < N95; i++) { const p = o + HALF - 2 - 2 * i; x[i] = t[p] * 95 + t[p + 1]; } return x; };
  const unpack = (x, t, o) => { for (let i = 0; i < N95; i++) { const p = o + HALF - 2 - 2 * i, q = Math.floor(x[i] / 95); t[p] = q; t[p + 1] = x[i] - q * 95; } };

  function locate(text) {                         // Uint8Array of 0..94 → place
    const t = text.slice(); shuffle(t);
    const [h, l] = convertPair(pack(t, 0), pack(t, HALF), B95, DEC);
    const a = divSmall(h, A, DEC), b = divSmall(l, B, DEC);
    addSmall(h, 1, DEC); addSmall(l, 1, DEC);
    return { floor: Uint16Array.from(h.subarray(0, NDEC)), section: Uint16Array.from(l.subarray(0, NDEC)), slot: a * B + b };
  }
  function read(floor, section, slot) {           // place → Uint8Array, or null off the end
    const h = Float64Array.from(floor), l = Float64Array.from(section);
    addSmall(h, DEC - 1, DEC); borrowFix(h); addSmall(l, DEC - 1, DEC); borrowFix(l);
    mulAddSmall(h, A, Math.floor(slot / B), DEC); mulAddSmall(l, B, slot % B, DEC);
    const [x, y] = convertPair(h, l, DEC, B95);
    for (const z of [x, y]) for (let i = N95; i < z.length; i++) if (z[i]) return null;   // past 95^HALF
    const t = new Uint8Array(CHARS); unpack(x, t, 0); unpack(y, t, HALF);
    unshuffle(t);
    return t;
  }
  // x + 9999 − 10000 = x − 1 : take one off limb 1 upward
  function borrowFix(x) { for (let i = 1; i < x.length; i++) { if (x[i] > 0) { x[i]--; return; } x[i] = DEC - 1; } }

  // how many floors and sections exist: ceil(95^HALF / 38) and / 2856
  function extent() {
    const m = new Float64Array(N95).fill(B95 - 1);            // 95^HALF − 1
    const [h, l] = convertPair(m, m, B95, DEC);
    divSmall(h, A, DEC); divSmall(l, B, DEC); addSmall(h, 1, DEC); addSmall(l, 1, DEC);
    return { floors: Uint16Array.from(h.subarray(0, NDEC)), sections: Uint16Array.from(l.subarray(0, NDEC)) };
  }
  return { locate, read, extent, shuffle, unshuffle, NDEC, CHARS, err: () => maxErr };
}
