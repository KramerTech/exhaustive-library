// node test/engine.test.js  – checks the FFT engine against exact BigInt arithmetic
const fs = require('fs'), path = require('path'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '../src/engine.js'), 'utf8');
const makeEngine = new Function(src + '; return makeEngine;')();
for (const pages of [0, 1.5, 411]) assert.throws(() => makeEngine(pages), RangeError);
// Each page adds 3200 base-95 digits. Check all three possible final
// section sizes, including a section that extends onto Side B.
let remainder = 1n;
const pageFactor = 95n ** 3200n % 108528n;
for (let pages = 1; pages <= 410; pages++) {
  remainder = remainder * pageFactor % 108528n;
  assert.equal(makeEngine(pages).lastSlots, Number(remainder));
}
for (const pages of [1, 2, 3, 7, 205, 410]) {
console.log(pages, 'pages');
const E = pages === 410 ? makeEngine() : makeEngine(pages);
assert.equal(E.CHARS, pages * 3200);
const half = E.CHARS / 2;
function checkPreview(loc, text) {
  const rank = E.spineRank(loc.floor, loc.section);
  assert.deepStrictEqual(E.preview(rank, loc.slot), text.slice(0, 8));
}
const time = (l, f) => { const t = performance.now(), r = f(); console.log(l.padEnd(34), (performance.now() - t).toFixed(0) + ' ms'); return r; };
const dec = x => { let s = ''; for (let i = x.length - 1; i >= 0; i--) s += String(x[i]).padStart(4, '0'); return BigInt(s); };
const big95 = (t, a, b) => b - a < 12 ? t.subarray(a, b).reduce((s, d) => s * 95n + BigInt(d), 0n)
  : (m => big95(t, a, m) * 95n ** BigInt(b - m) + big95(t, m, b))((a + b) >> 1);

const P = 95n ** BigInt(half);
const K = 108528n, width = (P + 2855n) / 2856n, capacity = width * K;
const last = P * P - 1n;
assert.equal(E.lastSlots, Number(last % K + 1n));
const ext = time('extent (cold)', () => E.extent());
assert.equal(dec(ext.floors), last / capacity + 1n);
assert.equal(dec(ext.sections), width);
assert.equal(dec(ext.topSections), last % capacity / K + 1n);
if (pages <= 3) {
  const one = new Uint16Array(E.NDEC); one[0] = 1;
  const next = x => {
    const a = x.slice();
    for (let i = 0; ++a[i] === 10000; i++) a[i] = 0;
    return a;
  };
  for (const [floor, section, slot] of [
    [one, one, 0], [one, ext.sections, 108527], [next(one), one, 0],
    [ext.floors, one, 108527], [ext.floors, ext.topSections, E.lastSlots - 1]
  ]) {
    const t = E.read(floor, section, slot);
    assert(t);
    const addr = { floor, section, slot };
    assert.deepStrictEqual(E.locate(t), addr);
    checkPreview(addr, t);
  }
  assert.equal(E.read(one, next(ext.sections), 0), null);
  assert.equal(E.read(ext.floors, next(ext.topSections), 0), null);
  assert.equal(E.read(next(ext.floors), one, 0), null);
}
console.log('floors digits', dec(ext.floors).toString().length, 'sections digits', dec(ext.sections).toString().length, 'leading', dec(ext.floors).toString().slice(0, 8));

const text = new Uint8Array(E.CHARS); [...'It was the best of times'].forEach((c, i) => text[i] = c.charCodeAt(0) - 32);
const loc = time('locate', () => E.locate(text));
checkPreview(loc, text);
const sh = text.slice(); E.shuffle(sh);
const hi = big95(sh, 0, half), lo = big95(sh, half, E.CHARS);
const rank = hi * P + lo;
assert.equal(dec(loc.floor), rank / capacity + 1n);
assert.equal(dec(loc.section), rank % capacity / K + 1n);
assert.equal(BigInt(loc.slot), rank % K);
const back = time('read (cold)', () => E.read(loc.floor, loc.section, loc.slot));
assert.deepEqual(Buffer.from(back), Buffer.from(text));

for (let k = 0; k < 6; k++) {              // random, all-zero and all-max books
  const r = new Uint8Array(E.CHARS); for (let i = 0; i < r.length; i++) r[i] = k == 0 ? 0 : k == 1 ? 94 : Math.random() * 95;
  if (k == 5) E.unshuffle(r.fill(94));     // the very last book in the building
  const l = E.locate(r); assert.deepEqual(Buffer.from(E.read(l.floor, l.section, l.slot)), Buffer.from(r));
  checkPreview(l, r);
  if (k == 5) { assert.equal(dec(l.floor), dec(ext.floors)); assert.equal(dec(l.section), dec(ext.topSections)); assert.equal(l.slot, E.lastSlots - 1); assert.equal(E.read(l.floor, l.section, l.slot + 1), null); }
}
time('read (warm)', () => E.read(loc.floor, loc.section, loc.slot)); time('locate (warm)', () => E.locate(text));
const n = E.read(loc.floor, loc.section, loc.slot === E.slots - 1 ? loc.slot - 1 : loc.slot + 1); let same = 0; for (let i = 0; i < n.length; i++) same += n[i] == text[i];
console.log('next book shares', (same / n.length * 95).toFixed(3), '× chance level');
console.log('worst FFT rounding error', E.err().toExponential(2), '(must stay < 0.5)'); assert(E.err() < 0.2);
console.log('OK');

}
