// node test/engine.test.js  – checks the FFT engine against exact BigInt arithmetic
const fs = require('fs'), path = require('path'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '../src/engine.js'), 'utf8');
const E = new Function(src + '; return makeEngine();')();
const time = (l, f) => { const t = performance.now(), r = f(); console.log(l.padEnd(34), (performance.now() - t).toFixed(0) + ' ms'); return r; };
const dec = x => { let s = ''; for (let i = x.length - 1; i >= 0; i--) s += String(x[i]).padStart(4, '0'); return BigInt(s); };
const big95 = (t, a, b) => b - a < 12 ? t.subarray(a, b).reduce((s, d) => s * 95n + BigInt(d), 0n)
  : (m => big95(t, a, m) * 95n ** BigInt(b - m) + big95(t, m, b))((a + b) >> 1);

const P = 95n ** 656000n;
const ext = time('extent (cold)', () => E.extent());
assert.equal(dec(ext.floors), (P - 1n) / 38n + 1n); assert.equal(dec(ext.sections), (P - 1n) / 2856n + 1n);
console.log('floors digits', dec(ext.floors).toString().length, 'sections digits', dec(ext.sections).toString().length, 'leading', dec(ext.floors).toString().slice(0, 8));

const text = new Uint8Array(E.CHARS); [...'It was the best of times'].forEach((c, i) => text[i] = c.charCodeAt(0) - 32);
const loc = time('locate', () => E.locate(text));
const sh = text.slice(); E.shuffle(sh);
const hi = big95(sh, 0, 656000), lo = big95(sh, 656000, 1312000);
assert.equal(dec(loc.floor), hi / 38n + 1n); assert.equal(dec(loc.section), lo / 2856n + 1n);
assert.equal(BigInt(loc.slot), hi % 38n * 2856n + lo % 2856n);
const back = time('read (cold)', () => E.read(loc.floor, loc.section, loc.slot));
assert.deepEqual(Buffer.from(back), Buffer.from(text));

for (let k = 0; k < 6; k++) {              // random, all-zero and all-max books
  const r = new Uint8Array(E.CHARS); for (let i = 0; i < r.length; i++) r[i] = k == 0 ? 0 : k == 1 ? 94 : Math.random() * 95;
  if (k == 5) E.unshuffle(r.fill(94));     // the very last book in the building
  const l = E.locate(r); assert.deepEqual(Buffer.from(E.read(l.floor, l.section, l.slot)), Buffer.from(r));
  if (k == 5) { assert.equal(dec(l.floor), dec(ext.floors)); assert.equal(dec(l.section), dec(ext.sections)); assert.equal(E.read(l.floor, l.section, l.slot + 1), null); }
}
time('read (warm)', () => E.read(loc.floor, loc.section, loc.slot)); time('locate (warm)', () => E.locate(text));
const n = E.read(loc.floor, loc.section, loc.slot + 1); let same = 0; for (let i = 0; i < n.length; i++) same += n[i] == text[i];
console.log('next book shares', (same / n.length * 95).toFixed(3), '× chance level');
console.log('worst FFT rounding error', E.err().toExponential(2), '(must stay < 0.5)'); assert(E.err() < 0.2);
console.log('OK');
