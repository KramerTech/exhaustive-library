// Guided descent. Speeds are log10 metres per second until the final
// timed descent, where a wall-clock countdown controls the remaining distance.
let tour = null;
const finalDrop = 5, cruiseSeconds = 600 - finalDrop;
const canBoost = d => !d.boost && d.remaining > 5 * finalDrop;
const rise = n => n * (n + 1) / 2;
const tourGoal = height => height - lg(cruiseSeconds * VT);
const pressCount = height => Math.ceil((Math.sqrt(1 + 8 * tourGoal(height)) - 1) / 2);
const pressWord = n => n === 1 ? 'press' : 'presses';
const multiplier = n => '1' + '0'.repeat(n) + '×';
// Read just the significant prefix of the floor number. At terminal speed
// one floor takes 3/44 seconds (12 ft at 120 mph). The previous presses
// divide that time by 10^rise(n). Keep six guard digits before rounding.
function finalMultiplier(n) {
  const low = rise(n) - 9;
  const prefix = BigInt(S.floor.str(S.floor.len - 1, low) || '0');
  const divisor = 44n * BigInt(cruiseSeconds) * 1000000n;
  const thousandths = (3n * prefix + divisor / 2n) / divisor;
  return (thousandths / 1000n) + '.' + String(thousandths % 1000n).padStart(3, '0') + '×';
}
const tourClock = t => Math.floor(Math.ceil(t) / 60) + ':' + String(Math.ceil(t) % 60).padStart(2, '0');
const tourNumber = log => log < 6 ? commas(10 ** log) : pow10(log, 2);

// Each leg takes two seconds. The pauses hold speed, never position.
// Integrate smoothstep so even a frame spanning two legs falls the right distance.
function firstBoost(t) {
  const stops = [
    [200 * .44704, 3.5, 'Two hundred miles an hour.', 'Try to pick out a single shelf. In the time it takes to blink, you’ll miss several floors.'],
    [50 * H, 4, 'Fifty floors a second.', 'Each floor is twelve feet high. Count to two and you’ve just fallen the height of a hundred-storey building.'],
    [343, 5, 'Mach 1.', 'Sound travels at about 343 metres per second in room-temperature air. Scream now and your screams will fall alongside you.'],
    [10 * VT, 0]
  ];
  let from = VT, distance = 0, story = ['Let’s ease into it.', 'We’ll take the first tenfold increase in stages. Enjoy the view while you can still tell the floors apart.'];
  for (const [to, hold, title, body] of stops) {
    const u = Math.min(1, t / 2);
    distance += 2 * (from * u + (to - from) * u ** 3 * (1 - u / 2));
    if (u < 1 && from === 343) story = ['Leaving sound behind.', 'That was your last chance to hear the top floor.'];
    if (u < 1) return { speed: from + (to - from) * u * u * (3 - 2 * u), distance, story };
    t -= 2;
    distance += to * Math.min(t, hold);
    story = [title, body];
    if (t < hold) return { speed: to, distance, story };
    t -= hold;
    from = to;
  }
  return { speed: from, distance: distance + t * from, done: true };
}

function tourRate(d) {
  if (d.phase === 'ramp') return lg(d.ramp.speed);
  if (d.phase === 'freefall') return lg(VT);
  if (d.phase === 'cruise') return d.height + lg(d.coastRate);
  return lg(Math.max(.00001, S.v)) + rise(d.n);
}

function tourStory(d) {
  if (d.phase === 'ramp') return d.ramp.story;
  const n = d.n, L = lg(VT) + rise(n), left = d.total - n;
  const travel = L + lg(YEAR) + 12 + 2 - d.height;
  const zeroes = Math.max(0, -Math.floor(travel) - 1);
  const intro = 'We’ve just jumped off the top floor of the library. I’d like to get us to the bottom floor in about ten minutes. At this rate we’re going to be a little late.';
  if (d.phase === 'jump') return ['Mind the railing.', intro];
  if (d.phase === 'freefall') return ['Feet first, please.', 'Back to a leisurely 120 mph. Those were the last of our extra zeroes. That’s the actual floor coming up.'];
  if (d.phase === 'landed') return [
    'Ground floor.',
    'We made it. ' + commas(d.n) + ' ' + pressWord(d.n) + (d.boost ? ', a little extra help near the end,' : '') + ' and one very patient floor.' +
    '<br><br>Before you go, try reading the story of your fall, which was sat on a shelf here before you even jumped.' +
    '<br><br>If you want to explore the first floor after, use the teleport buttons in the top-right.',
    d.bookError || ''
  ];
  if (d.phase === 'cruise') return approachStory(d);
  if (left === 1) return ['One press left.', "That enormous number below is the final multiplier. I've calculated it to get us right where we need to be to finally start our ten minute journey. Press it, and the “Up” percentage in the top-left will finally start to move."];
  if (d.movedAt !== undefined && d.age - d.movedAt < 6) return ['It moved!', 'That last decimal just changed. Even before our final press, we’ve finally left 100.000% Up.'];
  if (d.auto) {
    const done = n - d.auto.start;
    return ['I’ll take the button.', done < 24 ? 'Each click adds another zero to the next multiplier. Keep an eye on the floor number.' :
      done < 120 ? 'The last few digits are having quite a time. The first few haven’t been told we jumped.' :
      done < 240 ? 'If you’ve lost count, each line of zeroes below is still part of the same number.' :
      'I’m beginning to suspect the button is getting more exercise than we are.'];
  }
  if (n >= 19) {
    const batch = nextBatch(d);
    const forecast = zeroes > 12 ? 'Even a trillion years at this speed would round to 0.000000000000% of the trip.' : 'We’re getting close enough that a trillion years might actually help.';
    return [n === 19 ? 'May I borrow your finger?' : 'Still at 100.000%?', (n === 19 ?
      'The next press multiplies our speed by ' + multiplier(n + 1) + '. Imagine pressing once a second for ' + (batch === 300 ? 'five minutes' : batch + ' seconds') + '. I can do that part for you.' :
       'We’ve pressed it ' + commas(n) + ' times. There are ' + commas(left) + ' more ' + pressWord(left) + ' to go. ' + forecast + ' Shall I take the next ' + commas(batch) + '?')];
  }
  switch (n) {
    case 0: return ['Mind the railing.', intro, 'We’ve reached terminal velocity. At 120 mph, air resistance balances gravity. A good first step, but still too slow, I’m afraid. Try the button.'];
    case 1: return ['We’ve passed the sound barrier.', 'We’ve left your screams behind. We’re at Mach ' + (VT * 10 / 343).toFixed(2) + ', or ' + Math.round(VT * 10 / H) + ' floors a second at 12 feet per floor. After a trillion years, we’d still be 0.000000000000% of the way down. I could add another ' + commas(zeroes - 12) + ' zeroes after that decimal point before the first nonzero digit. Luckily, the button has grown stronger.'];
    case 2: return ['A thousand times terminal velocity.', 'Light travels at about 299,792 km/s in a vacuum. We’re doing ' + (10 ** L / 299792458 * 100).toFixed(4) + '% of light speed. You could drop a book now and have a very long time to regret it. Next up, a thousandfold increase.'];
    case 3: return ['Light has competition.', 'We’re at ' + (10 ** L / 299792458 * 100).toFixed(1) + '% of light speed. A beam from the top still beats us to the bottom floor. This is the last time we’ll be able to say that.'];
    case 4: return ['There goes physics.', 'We just passed light by a factor of ' + commas(Math.round(10 ** L / 299792458)) + '. Please direct any objections to the fiction department.'];
    case 5: return ['Think in light-years.', 'A light-year is the distance light travels in a year, about 9.46 trillion km. Every second we fall ' + (10 ** L / LY).toFixed(2) + ' light-years. In the time it took you to read that, you missed rather a lot of books.'];
    case 6: return ['We need a bigger ruler.', 'About ' + (10 ** L / LY / 1e6).toFixed(1) + ' million light-years every second. I’ve ordered a ruler the width of the observable universe. That’s about 93 billion light-years, edge to edge.'];
    case 7: return ['The ruler arrived.', 'And we’ve already fallen its entire length ' + commas(Math.round(10 ** L / UNI)) + ' times in one second. The top-left corner still says 100.000% Up.'];
    case 8: return ['Count the zeroes.', 'That button started at 10×. Now it has nine zeroes. Each press makes the next one ten times as powerful. This seemed generous at the time.'];
    case 9: return ['A small scheduling problem.', 'Even at this speed the trip would take roughly ' + duration(d.height - L) + '. I see now why nobody uses the stairs.'];
    case 10: return ['Let’s shorten the second.', 'A Planck time is a tiny unit of time from fundamental physics, about 5.39 × 10<sup>−44</sup> seconds. Can we cross an observable universe in one of those?'];
    case 11: return ['Almost. Relatively speaking.', 'We’re crossing about ' + (10 ** L * PLANCK / UNI * 100).toFixed(4) + '% of the observable universe per Planck time. This next press should do it.'];
    case 12: return ['One very busy instant.', 'We’re covering ' + tourNumber(L + lg(PLANCK / UNI)) + ' observable universe widths per Planck time. That universe-sized ruler from earlier is over three billion times too small now. I’ll have to return it.'];
    case 13: return ['A job for every atom.', 'Each of the roughly 10<sup>80</sup> atoms in our observable universe gets an observable universe of its own. That’s a 1 followed by 80 zeroes. Line them up one after the other.'];
    case 14: return ['Quite a queue.', 'Crossing that whole line now takes us about ' + (UNI * 1e80 / 10 ** L).toFixed(1) + ' seconds. One more button press and we’ll be doing nearly a quadrillion of those per second.'];
    case 15: return ['Every atom. Every second.', 'And now we cross that whole line ' + tourNumber(L - lg(UNI) - 80) + ' times per second. The percentage display is working.'];
    case 16: return ['One more absurd request.', 'Could we manage that entire line of universes in a single Planck time? I promise this is the last thing I’ll ask of the atoms.'];
    case 17: return ['The atoms can go home.', 'We cross ' + tourNumber(L + lg(PLANCK / UNI) - 80) + ' observable universes per atom per Planck time. I have officially run out of things to compare our speed to.<br><br>Nonetheless, if you peek over at the floor codes, we’re still basically crawling. It won’t help much, but the button will now make us go one quintillion times faster (10<sup>18</sup>).'];
     case 18: return ['How many presses was that?', 'Eighteen. That’s ' + (1800 / d.total).toFixed(2) + '% of the ' + commas(d.total) + ' ' + pressWord(d.total) + ' we need to fall through this ' + pages + '-page library in a reasonable amount of time.<br><br>Mind you, we’re not to ' + (1800 / d.total).toFixed(2) + '% of the speed we need. Each button press gets us an exponentially higher multiplier.<br><br>Our current share of the target speed is still effectively 0.0%, with a whole lot of room for extra zeroes after that decimal.'];
  }
}
function nextBatch(d) {
  return Math.min(d.total - d.n - 1, d.n === 19 ? 300 : d.n === 319 ? 600 : 1000);
}

function approachStory(d) {
  const t = d.remaining, p = 1 - d.rest;
  if (t <= 15) return ['The last few seconds.', 'There are still more floors beneath us than we could ever count. In ' + Math.ceil(t) + ' seconds there’ll be none.'];
  if (d.rest >= .999995 && d.elapsed < .01) return ['Watch the corner.', 'Keep your eye on 100.000% Up. For the first time, we’re going fast enough to see it change.'];
  if (d.sinceBoost < 6) return ['Five times faster.', (d.elapsed < 9 && d.movedAt === undefined ? 'There it goes! The display has finally left 100.000% Up. ' : '') + 'I’ve divided the remaining wait by five. We should reach the bottom floor in ' + tourClock(t) + '. Please keep your arms inside the universe.'];
  if (d.elapsed < 9 && d.movedAt !== undefined) return ['Right on schedule.', 'We’re on a ten-minute course. Take the express route any time to divide the remaining wait by five.'];
  if (d.elapsed < 9) return ['It moved!', 'There! We just left 100.000% Up. It took ' + commas(d.n) + ' ' + pressWord(d.n) + ' to budge that last decimal. We’re on a ten-minute course. The button can cut the remaining time to a fifth.'];
  if (p >= .9) return ['The last tenth.', 'A tenth of this library is still a library with almost the same number of digits in its height. We’ve saved it for dessert.'];
  if (p >= .84) return ['The home stretch.', d.boost ? 'We’re almost out of seconds. Curiously, we are still very well supplied with floors.' : 'Less than a hundred seconds left. The first ten seconds of this fall covered fewer than a hundred floors. These next ten will do rather better.'];
  if (p >= .75) return ['Three quarters down.', d.boost ? 'A quarter left. That’s about thirty seconds at express speed. The stairs have conceded.' : 'Less than two and a half minutes to go. The button is beginning to wonder if you’ve forgotten about it.'];
  if (p >= .65) return ['Two floors, one ceiling.', 'Every twelve feet we pass another ceiling, another floor, another set of shelves. Somewhere in there is a book that predicted exactly when you’d press the button.'];
  if (p >= .5) return ['Halfway down.', d.boost ? 'The roof is farther away than the floor now. For once, the trip to the bottom floor is shorter.' : 'We’ve passed the midpoint. The floor number has barely lost a digit. Our ten-minute appointment is looking surprisingly plausible.'];
  if (p >= .4) return ['A little perspective.', pages === 1 ? 'All this for a single page. It’s the number of different ways to fill it that makes the fall so long.' : 'Even a library of one-page books needs 79 presses. A remarkably long way down for a short read.'];
  if (p >= .25) return ['A quarter of the way.', d.boost ? 'Look at that percentage go. Remember when we needed an entire universe just to measure a second?' : 'You’ve resisted the button for over two minutes. A remarkable show of restraint, considering what we did to the last one.'];
  if (p >= .18) return ['A matter of timing.', d.boost ? 'It takes twenty-four seconds on the express route to pass a fifth of the building. A minute ago we were arguing with a decimal point.' : 'You’ve spent longer coasting than an express passenger would need for nearly the whole trip. Nice view, though.'];
  if (p >= .1) return ['Ten percent down.', 'The first tenth has gone by. At our original speed this much of the trip alone would have taken about ' + duration(d.height - 1 - lg(VT)) + '.'];
  return ['The numbers are moving.', d.boost ? 'One full percentage point every 1.2 seconds. We spent all those presses just to get the decimal point involved.' : 'One percentage point every six seconds. You can keep this pace, or take the express route whenever you like.'];
}

// Capture the browser's clock at each action. Keep the log only for this fall.
function fallEvent(d, code) {
  d.events.push({ code, at: new Date().toISOString() });
}

function fallBook(d) {
  const events = d.events;
  const start = events[0].at, finish = events.find(e => e.code === 'LAND').at;
  const first = events.find(e => e.code === 'P1').at;
  const automatic = events.filter(e => e.code.startsWith('A')).length;
  const elapsed = ((Date.parse(finish) - Date.parse(start)) / 1000).toFixed(3);
  const story = [
    'MY FALL THROUGH THE EXHAUSTIVE LIBRARY',
    '',
    'On ' + start.slice(0, 10) + ' at ' + start.slice(11, 23) + ' UTC, I let go of the top railing.',
    'My floor number had ' + commas(ext.floors.len) + ' digits. The one I wanted had just one.',
    'I waited ' + ((Date.parse(first) - Date.parse(start)) / 1000).toFixed(3) + ' seconds before I pressed the button for the first time.',
    'At fifty floors a second I tried to count the shelves. At Mach 1 my screams',
    'kept me company. A moment later I was falling too fast to hear them.',
    '',
    'I made ' + (d.n - automatic) + ' speed changes myself. I left ' + commas(automatic) + ' to the librarian.',
    'We ran out of universes to measure the distance with. The display still said',
    '100.000% Up. Then, after ' + commas(d.n) + ' ' + pressWord(d.n) + ', I saw that last decimal move.',
    d.boost ? 'With ' + d.expressAt + ' left on the clock, I took the express route.' :
      'I left the express button alone. I wanted all ten minutes of the view.',
    'At ' + finish.slice(11, 23) + ' UTC I reached floor 1, ' + elapsed + ' seconds after I jumped.',
    'I asked for my story. It had been sitting on this shelf the entire time.',
    ''
  ];
  // Four events per line. A new UTC date gets its own heading, even at midnight.
  const key = ['P = my press    A = automatic press    RUN = start a batch    5X = express'];
  const log = [];
  let date = '', column = 0;
  for (const { code, at } of events) {
    if (date !== at.slice(0, 10)) {
      date = at.slice(0, 10); column = 0;
      log.push('--- ' + date + ' UTC ' + '-'.repeat(61));
    }
    if (!column) log.push('');
    log[log.length - 1] += (code.padEnd(5) + ' ' + at.slice(11, 23)).padEnd(20);
    column = (column + 1) % 4;
  }
  let rows = [...story, ...key, ...log];
  // Even a one-page tour spanning many dates can keep every timestamp.
  if (rows.length > pages * 40) {
    rows = [...story.filter(Boolean).slice(0, 10), ...key, 'UTC timestamps in YYYYMMDDhhmmssSSS order'];
    for (let i = 0; i < events.length; i += 3) {
      rows.push(events.slice(i, i + 3).map(e => e.code.padEnd(5) + ' ' + e.at.replace(/\D/g, '')).join('   '));
    }
  }
  const text = new Uint8Array(pages * 3200);
  if (rows.length > pages * 40 || rows.some(line => line.length > 80)) throw new Error('The fall record is too long.');
  rows.forEach((line, row) => {
    for (let i = 0; i < line.length; i++) text[row * 80 + i] = line.charCodeAt(i) - 32;
  });
  return text;
}

async function readFallBook() {
  const d = tour;
  if (!d || d.phase !== 'landed' || d.locating) return;
  d.locating = true;
  if (d.events[d.events.length - 1].code !== 'READ') fallEvent(d, 'READ');
  renderTour(d);
  try {
    const r = await ask({ op: 'locate', text: fallBook(d) });
    if (tour !== d) return; // The reader chose to return while the worker was busy.
    closeTour();
    teleport({ floor: new Big(r.floor), section: new Big(r.section), slot: r.slot }, true);
  } catch (error) {
    if (tour !== d) return;
    d.locating = false;
    d.bookError = 'Couldn’t open the book. ' + error.message;
    renderTour(d);
  }
}

function startTour() {
  if (tour || !ext || panel || $('fade').classList.contains('on')) return;
  begin();
  const height = ext.floors.log() + lg(H);
  tour = {
    saved: { ...S }, rank: rankBase, aim: { ...aim }, height, total: pressCount(height),
    events: [], n: 0, phase: 'jump', age: 0, elapsed: 0, sinceBoost: Infinity, rest: 1,
    boost: false, auto: null, last: performance.now(), pulse: 0, dust: 0
  };
  fallEvent(tour, 'JUMP');
  if (document.pointerLockElement) document.exitPointerLock();
  for (const k in keys) keys[k] = false;
  drag = hover = target = null;
  Object.assign(S, {
    floor: ext.floors.clone(), section: Big.parse('1', NLIMB), mode: 'fall',
    x: 60 * BAY, y: 0, z: -EDGE - .45, yaw: -2.75, pitch: -.62,
    v: 0, vx: 0, vy: 0, vz: 0, rate: -Infinity, rateS: -Infinity, E: 0, acc: 0,
    col: null, grab: null, vault: 0, und: 0, undS: 0, toTop: 0, air: false,
    blur: 0, smear: 0, light: 1, tod: 12 * 3600, eye: EYE, crouched: false
  });
  sectionLimits(); refreshDigits(); U.uSecIndex.value = 1 % LOOP;
  rankBase = spine.spineRank(S.floor.a, S.section.a);
  document.body.classList.add('touring');
  $('tour').hidden = false;
  $('tourCard').scrollTop = 0;
  $('tourCard').focus({ preventScroll: true });
  renderTour(tour);
}
function closeTour() {
  if (!tour) return;
  Object.assign(S, tour.saved); Object.assign(aim, tour.aim); rankBase = tour.rank;
  tour = null;
  U.uSecIndex.value = S.section.mod(LOOP); refreshDigits();
  U.uStreak.value = U.uWarp.value = 0;
  document.body.classList.remove('touring');
  $('tour').hidden = true; $('diveb').focus({ preventScroll: true });
  hudT = 0; slowWalkUntil = 0;
}
function tourPress() {
  const d = tour;
  if (!d || d.auto || d.phase === 'freefall' || d.phase === 'jump' || d.phase === 'ramp') return;
  if (d.phase === 'landed') return;
  if (d.phase === 'cruise') {
    if (!canBoost(d)) return;
    fallEvent(d, '5X'); d.expressAt = tourClock(d.remaining);
    d.boost = true; d.sinceBoost = 0; d.remaining /= 5; d.coastRate = d.rest / (d.remaining - finalDrop); d.pulse = 1;
  } else if (d.n >= 19 && d.n < d.total - 1) {
    fallEvent(d, 'RUN');
    d.auto = { start: d.n, end: d.n + nextBatch(d), time: 0 };
  } else {
    d.n++; fallEvent(d, 'P' + d.n); d.pulse = 1;
    if (d.n === 1) {
      d.phase = 'ramp'; d.rampTime = 0; d.ramp = firstBoost(0); d.pulse = .25;
    } else if (d.n === d.total) {
      d.phase = 'cruise'; d.remaining = cruiseSeconds + finalDrop; d.coastRate = d.rest / cruiseSeconds;
    }
  }
  renderTour(d);
}

// Recompute from the original height so rounding never accumulates. Each
// displayed block needs its own leading digit, even far below the top limbs.
function coastFloor(floor, full, fraction) {
  const top = full.top(), factor = Math.round(fraction * 1e11);
  let carry = 0, previous = 0;
  for (let i = 0; i <= top + 3; i++) {
    const v = (i <= top ? full.a[i] * factor : 0) + carry;
    carry = Math.floor(v / 10000);
    const limb = v - carry * 10000;
    // Divide by 10^11: discard two limbs and three digits of the next.
    if (i >= 3) {
      const j = i - 3, value = (limb % 1000) * 10 + previous;
      floor.a[j] = value;
    }
    previous = Math.floor(limb / 1000);
  }
  floor.t = top;
}
// At terminal velocity the physical height is small enough to use metres.
// Derive both the storey and camera offset from one distance, including
// partial frames crossing the transition or a floor boundary.
function finishFreefall(d, dt) {
  if (d.remaining <= 0) {
    fallEvent(d, 'LAND');
    d.phase = 'landed'; d.auto = null;
    S.floor = Big.parse('1', NLIMB); S.y = S.v = S.E = S.und = 0;
    S.toTop = Infinity; S.rate = -Infinity; S.mode = 'walk';
    U.uStreak.value = 0; refreshDigits();
    rankBase = spine.spineRank(S.floor.a, S.section.a);
    return;
  }
  const metres = VT * d.remaining, floors = Math.floor(metres / H);
  if (d.phase !== 'freefall') {
    d.phase = 'freefall'; d.auto = null;
    S.floor = Big.parse(String(floors + 1), NLIMB);
    S.v = VT; S.rate = lg(VT); S.E = S.acc = S.und = 0; S.toTop = Infinity;
    refreshDigits();
    rankBase = spine.spineRank(S.floor.a, S.section.a);
  } else {
    const delta = floors + 1 - S.floor.small();
    if (delta) moveFloor(delta);
  }
  S.y = metres - floors * H;
  d.dust += dt * (reduced ? .15 : 1);
  S.pitch += ((reduced ? -.62 : -1.32) - S.pitch) * (1 - Math.exp(-dt * 3));
}

function advanceTour(d, dt) {
  d.age += dt;
  d.pulse *= Math.exp(-dt * 3);
  if (d.phase === 'landed') {
    S.pitch *= Math.exp(-dt * 2.5);
    return;
  }
  if (d.phase === 'freefall') {
    d.remaining = Math.max(0, d.remaining - dt);
    return finishFreefall(d, dt);
  }
  if (d.phase === 'jump' && d.age >= 12) {
    d.phase = 'buttons'; d.pulse = .4;
  }
  if (d.auto) {
    const a = d.auto;
    a.time += dt;
    // Show every intervening multiplier, even on slow displays.
    if (a.time >= 1 / 30) {
      a.time = 0; d.n++; fallEvent(d, 'A' + d.n);
      if (d.n === a.end) { d.auto = null; d.pulse = .6; }
    }
  }
  const jumping = d.phase === 'jump';
  S.v = jumping ? VT * Math.tanh(9.81 * d.age / VT) : VT;
  let rampDistance;
  if (d.phase === 'ramp') {
    const previous = d.ramp;
    d.rampTime += dt;
    d.ramp = firstBoost(d.rampTime);
    rampDistance = d.ramp.distance - previous.distance;
    if (d.ramp.done) { d.phase = 'buttons'; d.pulse = .5; }
  }
  const L = tourRate(d);
  if (d.phase === 'cruise') {
    d.elapsed += dt; d.sinceBoost += dt;
    d.remaining = Math.max(0, d.remaining - dt);
    d.rest = Math.max(0, d.remaining - finalDrop) * d.coastRate;
  } else {
    d.rest = Math.max(0, d.rest - (rampDistance === undefined ? dt * 10 ** (L - d.height) : rampDistance * 10 ** -d.height));
  }
  if (d.phase !== 'cruise' && d.rest < .999995 && d.movedAt === undefined) d.movedAt = d.age;
  if (d.rest <= 0) {
    if (d.phase !== 'cruise') d.remaining = finalDrop;
    return finishFreefall(d, Math.max(0, finalDrop - d.remaining));
  }
  S.rate = L; S.E = Math.max(0, L - lg(VT));
  const step = L + lg(dt / H);
  if (d.phase === 'cruise') {
    if (d.nextMapUpdate === undefined || d.age >= d.nextMapUpdate) {
      coastFloor(S.floor, ext.floors, d.rest);
      d.nextMapUpdate = d.age + .045;
    }
    S.toTop = Infinity;
  } else if (step < 9) {
    S.acc += (rampDistance ?? dt * 10 ** L) / H;
    const floors = Math.floor(S.acc); S.acc -= floors;
    if (floors) moveFloor(-floors);
  } else {
    S.floor.addLog(step, -1); S.toTop = Infinity;
  }
  // Only the visual scroll is capped. The counter uses the actual distance.
  const motion = reduced ? .15 : 1;
  S.y = (S.y - Math.min(10 ** Math.min(3, L), 44) * dt * motion) % H;
  S.z = -EDGE - .45 + (EDGE - .6) * (1 - Math.exp(-d.age * .36));
  S.yaw = -2.75 + motion * (.34 * Math.sin(d.age / 11) + .38 * (1 - Math.exp(-d.age / 9)));
  S.pitch = -.62 - motion * (.48 * (1 - Math.exp(-d.age / 5)) + .13 * Math.sin(d.age / 7) + .13 * d.pulse);
  d.dust += dt * motion * (Math.min(1, S.v / VT) + Math.min(4, d.n * .23) + 3 * d.pulse);
}
function tickTour(now) {
  const d = tour, dt = Math.max(0, (now - d.last) / 1000);
  d.last = now;
  if (!document.hidden) advanceTour(d, dt);
  renderTour(d);
}

function renderTour(d) {
  const [title, story, extra = ''] = tourStory(d), drop = d.phase === 'freefall', cruise = d.phase === 'cruise' || drop, done = d.phase === 'landed';
  const jump = d.phase === 'jump', batch = !cruise && d.n >= 19 && d.n < d.total - 1;
  const ramp = d.phase === 'ramp', L = tourRate(d);
  const pct = Math.min(100, 100 * 10 ** (L - d.height + lg(cruiseSeconds)));
  const status = done ? 'Arrived' : drop ? 'Free fall' : cruise ? (d.boost ? 'Express' : 'Coasting') : d.auto ? 'Automatic' : jump ? 'Free fall' : ramp ? 'First boost' : 'Descent';
  setH('tourStage', status);
  if ($('tourTitle')._h !== title) $('tourCopy').scrollTop = 0;
  setH('tourTitle', title); setH('tourStory', story); setH('tourExtra', extra);
  setH('tourCount', '');
  setH('tourSpeed', done ? '0 mph' : jump || drop ? Math.round(S.v / .44704) + ' mph' : L < 16 ? speed(L) : tourNumber(L - lg(H)) + ' floors/s');
  setH('tourMetric', cruise || done ? 'Time left' : 'Of target speed');
  setH('tourValue', cruise || done ? tourClock(d.remaining) : pct.toFixed(6) + '%');
  $('tourFill').style.width = 100 * (1 - d.rest) + '%';
  const book = $('tourBook');
  $('tourClose').hidden = done;
  $('tourNext').hidden = done;
  const focusBook = done && (book.hidden || (book.disabled && !d.locating));
  book.hidden = !done;
  book.disabled = !!d.locating;
  setH('tourBook', d.locating ? 'Finding my book…' : 'Read about my fall');
  if (focusBook) book.focus({ preventScroll: true });
  const button = $('tourNext');
  button.disabled = jump || ramp || !!d.auto || (cruise && !canBoost(d));
  const power = d.n + 1;
  const factor = done || jump ? '' : ramp ? (d.ramp.speed / VT).toFixed(2) + '×' : cruise ? (canBoost(d) ? '5×' : '') : power === d.total ? finalMultiplier(d.n) : multiplier(power);
  const normalBoost = !done && !jump && !ramp && !drop && !cruise && !d.auto && !batch && d.n + 1 !== d.total;
  const label = done ? '' : jump ? 'Accelerating…' : ramp ? 'Speed multiplier' : drop ? 'Terminal velocity' : cruise ? (canBoost(d) ? 'Take the express route' : d.boost ? 'Express descent' : 'Final approach') :
    d.auto ? 'Next automatic boost · ' + commas(power) : batch ? 'Press for me · ' + nextBatch(d) + ' times' : d.n + 1 === d.total ? 'Start the ten-minute descent' : 'Go';
  setH('tourAction', label);
  // Long factors use the space below the narration, never resize the controls.
  const long = factor.length > 22;
  setH('tourFactor', long ? '' : factor);
  setH('tourSuffix', normalBoost ? 'faster' : '');
  setH('tourDigits', long ? factor : '');
  $('tourDigits').classList.toggle('dense', factor.length > 600);
}
// The dust follows the same vertical axis as the shaft. Wrap each trail
// below the camera so the perspective comes from the scene projection.
function makeTourDust() {
  const vertices = [];
  for (let i = 0; i < 650; i++) {
    const a = i * 2.39996323, r = 1.6 + 11 * Math.sqrt((i * .618034) % 1);
    for (const end of [0, 1]) vertices.push(Math.sin(a) * r, (i * .75487766) % 1, Math.cos(a) * r, end);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('trail', new THREE.Float32BufferAttribute(vertices, 4));
  const uniforms = { travel: { value: 0 }, power: { value: 0 }, burst: { value: 0 } };
  const m = new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec4 trail;
      uniform float travel,power,burst;
      varying vec4 tint;
      void main() {
        float offset=fract(trail.y+travel*.21);
        float y=mix(-120.,6.,offset)-trail.w*(.2+power*8.+burst*6.);
        vec3 w=vec3(cameraPosition.x+trail.x,y,trail.z);
        gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
        vec3 hue=mix(vec3(1.,.76,.36),vec3(.4,.9,1.),smoothstep(.12,.62,power));
        hue=mix(hue,vec3(.95,.5,.26),smoothstep(.7,1.,power));
        tint=vec4(hue,(1.-trail.w)*smoothstep(.0,.5,offset)*(1.-smoothstep(.88,1.,offset))*(.12+power*.4+burst*.3));
      }`,
    fragmentShader: 'varying vec4 tint; void main(){gl_FragColor=tint;}'
  });
  const dust = new THREE.LineSegments(g,m);
  dust.geometry.setDrawRange(0, vertices.length / 4);
  dust.frustumCulled = false; dust.renderOrder = 6; dust.visible = false;
  scene.add(dust);
  return dust;
}
