// node test/tour.test.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const read = file => fs.readFileSync(__dirname + '/../src/' + file, 'utf8');
const app = read('app.js');
const part = (a, b) => app.slice(app.indexOf(a), app.indexOf(b, app.indexOf(a)));
const setup = new Function('pages', 'assert', [
  read('big.js'), read('engine.js'), read('tour.js'),
  part('function positionPercent', 'let hudT'),
  part('function sectionLimits()', 'function advanceSection'),
  part('function moveFloor(n)', 'function moveSection(n)'),
  `
  const VT = 120 * .44704, H = 3.6576, WALL = 18.24, EDGE = 15.24, EYE = 1.65, BAY = 2.2098, LOOP = 1, reduced = false;
  const spine = makeEngine(pages), NLIMB = spine.NDEC, a = spine.extent();
  const ext = { floors: new Big(a.floors), sections: new Big(a.sections), topSections: new Big(a.topSections) };
  const S = { floor: Big.parse('4356', NLIMB), section: Big.parse('7456', NLIMB), mode:'walk', x:98, z:18, y:0, yaw:1, pitch:.3 };
  let rankBase = spine.spineRank(S.floor.a, S.section.a);
  const keys = {}, aim = {}, U = { uSecIndex:{}, uStreak:{}, uWarp:{} };
  let panel, drag, hover, target, slowWalkUntil, hudT;
  function refreshDigits() {}
  function begin() {}
  const elements = {}, $ = id => elements[id] ||= { style:{}, focus(){}, classList:{ toggle(){}, contains(){return false;} } };
  const document = { body:{classList:{add(){},remove(){}}} };
  const setH = (id,h) => { $(id).text = h; };
  let destination, resolve;
  function teleport(p,open) { destination={p,open}; }
  function ask({text}) { return new Promise(ok => { resolve=()=>ok(spine.locate(text)); }); }
  return { readFallBook, finish(){ resolve(); }, get destination(){return destination;}, S, ext, $, startTour, closeTour, tourPress, positionPercent, fallBook, spine, get d(){return tour},
    step(dt){advanceTour(tour,dt);renderTour(tour);} };
  `
].join('\n'));
for (const pages of [1, 410]) {
  const game = setup(pages, assert), { S, $, startTour, tourPress, closeTour, step } = game;
  const start = { ...S };
  for (const boostAfter of [null, 0, 300]) {
    startTour(); const d = game.d;
    assert.equal(d.total, pages === 1 ? 79 : 1611);
    assert.equal(S.floor.cmp(game.ext.floors),0);
    step(5); assert($('tourNext').disabled);
    const intro = $('tourStory').text;
    assert.equal($('tourCount').text, '');
    assert(intro.includes('to the bottom floor')); assert.equal($('tourExtra').text, '');
    step(7); assert.equal(d.phase,'buttons');
    assert.equal($('tourStory').text, intro); assert($('tourExtra').text.includes('terminal velocity'));
    tourPress();
    assert.equal(d.phase, 'ramp');
    step(1); assert(10 ** S.rate > 120 * .44704 && 10 ** S.rate < 200 * .44704);
    for (const [dt, speed] of [[1,200*.44704],[3.5,200*.44704],[2,50*3.6576],[4,50*3.6576],[2,343],[5,343]]) {
      step(dt); assert(Math.abs(10 ** S.rate - speed) < 1e-8);
      assert($('tourNext').disabled); tourPress(); assert.equal(d.n,1);
    }
    step(2); assert.equal(d.phase,'buttons'); assert.equal($('tourSpeed').text,'1,200 mph');
    assert.equal($('tourFactor').text,'100×');
    assert.equal($('tourAction').text,'Go'); assert.equal($('tourSuffix').text,'faster');
    for (let i = 0; i < 4000 && d.phase !== 'cruise'; i++) {
      const prev = d.n;
      if (!d.auto) {
        assert.equal($('tourCount').text, '');
        const factor = $('tourFactor').text || $('tourDigits').text;
        if (d.n + 1 === d.total) {
          assert($('tourStory').text.includes('the final multiplier'));
          assert.match(factor, /^\d+\.\d{3}×$/);
          const integer = factor.split('.')[0];
          const logFactor = Math.log10(Number(integer.slice(0,15))) + Math.max(0, integer.length - 15);
          const before = S.rate;
          tourPress();
          assert(Math.abs(d.height + Math.log10(d.coastRate) - before - logFactor) < 1e-8);
          if (boostAfter === null) console.log('Final multiplier digits', pages, integer.length);
        } else {
          assert.equal(factor, '1' + '0'.repeat(d.n + 1) + '×');
          tourPress();
        }
      }
      step(.04);
      assert(d.n <= prev + 1);
      if (d.auto) assert.equal(($('tourFactor').text || $('tourDigits').text), '1' + '0'.repeat(d.n + 1) + '×');
      assert(!/NaN|Infinity|undefined/.test($('tourStory').text + $('tourSpeed').text));
    }
    assert.equal(d.phase,'cruise');
    assert.equal(d.n,d.total);
    assert.equal($('tourValue').text,'10:00');
    assert.equal($('tourFactor').text,'5×');
    assert.notEqual(game.positionPercent(S.floor,game.ext.floors),'100.000%');
    if (boostAfter !== null) {
      step(boostAfter); tourPress();
      assert.equal($('tourValue').text,boostAfter ? '1:00' : '2:00');
    }
    const before = d.rest, time = d.remaining;
    step(time/2);
    const midway = before * (time/2 - 5) / (time - 5);
    assert.equal(game.positionPercent(S.floor,game.ext.floors),(100*midway).toFixed(3) + '%');
    step(d.remaining - 5.01);
    assert.equal(d.phase,'cruise');
    step(.02);
    assert.equal(d.phase,'freefall');
    assert.equal(S.floor.small(),74);
    assert.equal(S.mode,'fall');
    assert.equal(S.E,0);
    assert.equal($('tourSpeed').text,'120 mph');
    assert($('tourNext').disabled && $('tourBook').hidden);
    tourPress();
    assert.equal(d.phase,'freefall');
    for (let i = 0; i < 99; i++) {
      step(.05);
      const altitude = (S.floor.small() - 1) * 3.6576 + S.y;
      assert(Math.abs(altitude - 120 * .44704 * d.remaining) < 1e-8);
      assert(S.y >= 0 && S.y < 3.6576);
      assert.notEqual(d.events.at(-1).code,'LAND');
    }
    step(d.remaining);
    assert.equal(d.phase,'landed'); assert.equal(S.floor.small(),1);
    assert.equal($('tourBook').hidden, false);
    assert.equal($('tourBook').text,'Read about my fall');
    assert($('tourNext').hidden && $('tourClose').hidden);
    assert.equal($('tourStory').text.includes('a little extra help near the end'),boostAfter !== null);
    assert($('tourStory').text.includes('teleport buttons in the top-right'));
    tourPress();
    assert.equal(game.d, d);
    assert.equal(d.events[0].code,'JUMP'); assert.equal(d.events.at(-1).code,'LAND');
    assert.equal(d.events.filter(e => /^[PA]\d+$/.test(e.code)).length,d.total);
    assert.equal(d.events.some(e => e.code === '5X'),boostAfter !== null);
    const events = [...d.events, {code:'READ', at:new Date().toISOString()}];
    const text = game.fallBook({...d, events});
    assert.equal(text.length, pages * 3200);
    const story = Buffer.from(text).map(c => c+32).toString('ascii');
    assert(story.startsWith('MY FALL'));
    for (const e of events) {
      assert(story.includes(e.at.slice(0,10)));
      assert(story.includes(e.code.padEnd(5) + ' ' + e.at.slice(11,23)));
    }
    if (boostAfter === 0) {
      const addr = game.spine.locate(text);
      assert.deepEqual(game.spine.read(addr.floor,addr.section,addr.slot),text);
    }
    closeTour();
    for (const k of Object.keys(start)) assert.equal(S[k],start[k]);
  }
  startTour(); step(3); closeTour();
  assert.equal(S.floor.small(),4356);
  console.log('Tour OK',pages);
}

async function testBookAction() {
  const game = setup(1, assert);
  const land = () => {
    game.startTour(); game.step(12); game.tourPress(); game.step(21);
    while (game.d.phase !== 'cruise') {
      if (!game.d.auto) game.tourPress();
      game.step(.04);
    }
    game.step(600);
  };
  land();
  const canceled = game.readFallBook();
  game.closeTour(); game.finish(); await canceled;
  assert.equal(game.destination,undefined);
  land();
  const pending = game.readFallBook();
  const expected = game.fallBook(game.d);
  game.finish(); await pending;
  assert.equal(game.d,null);
  const {p,open} = game.destination;
  assert(open);
  assert.deepEqual(game.spine.read(p.floor.a,p.section.a,p.slot),expected);
  console.log('Book lookup, teleport and cancellation OK');
}
testBookAction().catch(error => {console.error(error); process.exitCode=1;});

// The map samples the entire coordinate during the coast, including the units.
const checkMap = new Function('assert', read('big.js') + read('tour.js') + read('grid.js') + `
  const digits = '98765432109876543210'.repeat(130);
  const full = Big.parse(digits, 652), floor = full.clone();
  for (const factor of [100000000000, 99999999999, 54321098765, 1, 0]) {
    coastFloor(floor, full, factor / 1e11);
    const expected = BigInt(digits) * BigInt(factor) / 100000000000n;
    assert.equal(floor.str(floor.len-1, 0), String(expected));
  }
  const H = 3.6576, ND = 3163;
  for (let pages = 1; pages <= 410; pages++) {
    const digits = Math.floor(pages * 1600 * lg(95) - lg(38)) + 1;
    const { side, count, start, blockOf } = floorGridLayout(digits);
    assert(count <= side ** 2);
    assert.equal(start(0), 0);
    assert.equal(start(count), digits);
    if (pages === 1) assert.equal(side, 8);
    if (pages === 410) assert.equal(side, 34);
    for (let b = 0; b < count; b++) {
      const length = start(b + 1) - start(b);
      assert(length <= side ** 2 && Math.abs(length - count) <= 2);
      assert.equal(blockOf(start(b)), b);
      assert.equal(blockOf(start(b + 1) - 1), b);
    }
  }
  assert.equal(floorFocus(-Infinity), ND - 1);
  assert.equal(floorFocus(lg(53.6)), ND - 3); // ~147 floors in ten seconds
  assert.equal(floorFocus(lg(53.6) + 1024), ND - 1027);
  assert.equal(floorFocus(4000), 0);
`);
checkMap(assert);
