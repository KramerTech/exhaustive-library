/* ───────────────────────────────────────────────────────────────────────────
   ABSOLUTE COORDINATES. Your storey and section are each a 1,297,38x-digit
   integer: 324,348 base-10,000 limbs, 649 KB apiece, 1.3 MB for the pair. The
   3D scene only ever sees a chunk around you; crossing into the next storey or
   section carries ±1 into these arrays.
   ─────────────────────────────────────────────────────────────────────────── */
class Big {
  constructor(a) { this.a = a; this.t = a.length - 1; }
  static random(n, len, lead5) {                // a random place below lead5·10^(len−5)
    const a = new Uint16Array(n); for (let i = 0; i < n; i++) a[i] = Math.random() * 10000;
    const b = new Big(a); b.zeroFrom(len);
    const s = String(1 + Math.floor(Math.random() * (lead5 - 1))).padStart(5, '0'); for (let i = 0; i < 5; i++) b.setDigit(len - 1 - i, +s[i]);
    return b;
  }
  clone() { return new Big(this.a.slice()); }
  top() { let t = Math.min(this.t + 2, this.a.length - 1); while (t > 0 && !this.a[t]) t--; return this.t = t; }
  get len() { const t = this.top(); return t * 4 + String(this.a[t]).length; }
  digit(p) { const v = this.a[p >> 2]; return v === undefined ? 0 : Math.floor(v / [1, 10, 100, 1000][p & 3]) % 10; }
  setDigit(p, d) { const m = [1, 10, 100, 1000][p & 3]; this.a[p >> 2] += (d - this.digit(p)) * m; this.t = this.a.length - 1; }
  zeroFrom(p) { const q = p >> 2; for (let i = q + 1; i < this.a.length; i++) this.a[i] = 0; if (q < this.a.length) this.a[q] %= [1, 10, 100, 1000][p & 3]; this.t = Math.min(q, this.a.length - 1); }
  str(hi, lo) { let s = ''; for (let p = hi; p >= lo; p--) s += this.digit(p); return s; }     // digits hi…lo inclusive
  low8() { return this.a[0] + this.a[1] * 10000; }
  mod(m) { let r = 0; for (let i = this.top(); i >= 0; i--) r = (r * 10000 + this.a[i]) % m; return r; }
  log() { const t = this.top(); let v = 0; for (let i = t; i > t - 5; i--) v = v * 10000 + (i >= 0 ? this.a[i] : 0); return v ? Math.log10(v) + (t - 4) * 4 : -Infinity; }
  small() { return this.top() > 2 ? Infinity : this.a[0] + this.a[1] * 1e4 + this.a[2] * 1e8; }
  cmp(b) { for (let i = this.a.length - 1; i >= 0; i--) if (this.a[i] !== b.a[i]) return this.a[i] < b.a[i] ? -1 : 1; return 0; }
  add(v, q = 0) {                               // add signed integer v·10000^q, |v| < 9e15
    for (let i = q; v !== 0 && i < this.a.length; i++) { const s = this.a[i] + v, c = Math.floor(s / 10000); this.a[i] = s - c * 10000; v = c; if (i > this.t && this.a[i]) this.t = i; }
    return v;                                   // nonzero = ran off the end
  }
  addLog(L, sign) {                             // add ±10^L
    if (L < 14) return this.add(sign * Math.floor(10 ** L + 1e-6));
    const e = Math.floor(L) - 10, q = e >> 2; return this.add(sign * Math.round(10 ** (L - Math.floor(L) + 10)) * [1, 10, 100, 1000][e & 3], q);
  }
  scramble(from, to) { for (let i = Math.max(0, from); i < Math.min(to, this.t); i++) this.a[i] = Math.random() * 10000; }
  static diff(a, b) {                           // |a − b|
    const s = a.cmp(b); if (s < 0) [a, b] = [b, a]; const r = new Uint16Array(a.a.length); let c = 0;
    for (let i = 0; i < r.length; i++) { let v = a.a[i] - b.a[i] - c; c = v < 0 ? 1 : 0; r[i] = v + c * 10000; } const g = new Big(r); g.sign = s; return g;
  }
  toString() { const o = [String(this.a[this.top()])]; for (let i = this.t - 1; i >= 0; i--) o.push(String(this.a[i]).padStart(4, '0')); return o.join(''); }
  static parse(s, n) { const a = new Uint16Array(n); for (let i = 0, e = s.length; e > 0 && i < n; i++, e -= 4) a[i] = +s.slice(Math.max(0, e - 4), e); return new Big(a); }
}

/* ── magnitudes too large for a float are carried as their log10 ── */
const ladd = (a, b) => { if (a < b) [a, b] = [b, a]; return b === -Infinity ? a : a + Math.log10(1 + 10 ** (b - a)); };
const YEAR = 31557600, LY = 9.4607e15, UNI = 8.8e26, PLANCK = 5.391e-44, AGE = 13.8e9;
const lg = Math.log10, commas = n => Math.round(n).toLocaleString('en-US');
const pow10 = (L, digits = 1) => { let e = Math.floor(L), m = 10 ** (L - e); if (+m.toFixed(digits) >= 10) { m = 1; e++; } return e > 1e5 ? `10<sup>${commas(e)}</sup>` : `${m.toFixed(digits)} × 10<sup>${commas(e)}</sup>`; };
const words = L => { if (L < 3) return (10 ** L).toLocaleString('en-US', { maximumFractionDigits: L < 1 ? 1 : 0 }); if (L < 6) return commas(10 ** L);
  const n = ['million', 'billion', 'trillion'], k = Math.floor(L / 3) - 2; return k < 3 ? `${(10 ** (L - 3 * k - 6)).toPrecision(3)} ${n[k]}` : pow10(L); };
function duration(L) {                          // log10 seconds → text
  if (L === -Infinity) return 'no time'; const s = 10 ** Math.min(L, 300);
  if (s < 1e-3) return `${pow10(L)} seconds`; if (s < 90) return `${s < 10 ? s.toFixed(1) : Math.round(s)} seconds`; if (s < 5400) return `${Math.round(s / 60)} minutes`; if (s < 172800) return `${(s / 3600).toFixed(1)} hours`; if (s < YEAR * 2) return `${commas(s / 86400)} days`;
  return `${words(L - lg(YEAR))} years`;
}
function speed(L) {                             // log10 m/s → text
  const v = 10 ** Math.min(L, 300);
  if (v < 1e4) return `${commas(v * 2.23694)} mph`; if (v < 2.998e7) return `${commas(v / 1000)} km/s`; if (v < LY) return `${words(L - lg(2.998e8))} × light speed`;
  if (v < UNI * .1) return `${words(L - lg(LY))} light-years / s`; if (L < lg(UNI / PLANCK) - 1) return `${words(L - lg(UNI))} universes / s`;
  return `${words(L - lg(UNI / PLANCK))} universes / Planck time`;
}
function distance(L) {
  const m = 10 ** Math.min(L, 300); if (m < 1000) return `${Math.round(m)} m`; if (m < 1e9) return `${words(L - 3)} km`; if (m < LY * .1) return `${words(L - lg(1.496e11))} × Earth–Sun`;
  if (m < UNI * .1) return `${words(L - lg(LY))} light-years`; return `${words(L - lg(UNI))} observable universes`;
}
