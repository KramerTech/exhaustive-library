// Follow the leading place of ten seconds' travel, independent of frame
// duration and of carries or borrows in the current floor number.
function floorFocus(rate) {
  const place = Math.floor(rate + lg(10 / H));
  return ND - 1 - Math.max(0, Math.min(ND - 1, place));
}

// Split the digits evenly across two square grids. Block boundaries are
// proportional so the last subcode is just as full as the first.
function floorGridLayout(digits) {
  const count = Math.ceil(Math.sqrt(digits));
  const side = Math.ceil(Math.sqrt(count));
  const start = block => Math.floor(block * digits / count);
  const blockOf = index => Math.ceil((index + 1) * count / digits) - 1;
  return { count, side, start, blockOf };
}

// Decimal positions are fixed for the selected page count, most significant first.
function createFloorMap() {
  const colors = ['#800000','#ff7100','#006c25','#002afa','#aa00f5',
                  '#ff0000','#ffda00','#00ff24','#00ffff','#ff00ff'];
  const { count, side, start, blockOf } = floorGridLayout(ND);
  const map = $('floorMap');
  const detail = $('digitDetail'), caption = $('digitCaption');
  let block = -1, inspecting = false;
  colors.forEach((color, digit) => {
    const key = document.createElement('span');
    key.style.background = color;
    key.style.color = [0,2,3,4].includes(digit) ? 'white' : 'black';
    key.textContent = digit;
    $('digitKey').append(key);
  });

  // Hash the decimal place with the frame so the two views agree without
  // generating a million random digits or changing the floor coordinate.
  let frame = 0, cutoff = 0;
  function displayDigit(p) {
    if (p >= cutoff) return S.floor.digit(p);
    let x = Math.imul(p, 0x9e3779b1) ^ frame;
    x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
    x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
    return ((x ^ (x >>> 16)) >>> 0) % 10;
  }
  function update(dt, refresh) {
    if (ratio !== window.devicePixelRatio) fitGrids();
    const step = S.mode === 'fall' && !reduced ? S.rate + lg(dt / H) : -Infinity;
    const next = step >= 3 ? Math.min(Math.floor(step), S.floor.len - 1) : 0;
    if (!refresh && !next && !cutoff) return;
    cutoff = next;
    frame++;
    draw();
  }

  // Pack the colors once in the canvas's native RGBA byte order.
  const palette = new Uint32Array(new Uint8Array([...colors, '#243432'].flatMap(hex =>
    [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).concat(255))).buffer);

  function raster(id) {
    const n = side;
    const canvas = $(id), marker = canvas.nextElementSibling;
    const source = document.createElement('canvas');
    source.width = source.height = n;
    const cells = source.getContext('2d'), ctx = canvas.getContext('2d');
    const image = cells.createImageData(n, n), pixels = new Uint32Array(image.data.buffer);
    function blit() {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    }
    function resize(available, ratio) {
      // Both the backing store and the displayed grid span an integral
      // number of physical pixels per cell, even at fractional browser zoom.
      const cell = Math.max(1, Math.floor((available * ratio + .01) / n));
      const extent = cell * n;
      canvas.parentElement.style.width = extent / ratio + 'px';
      if (canvas.width === extent && canvas.height === extent) return;
      canvas.width = canvas.height = extent;
      blit();
    }
    function index(e) {
      const r = canvas.getBoundingClientRect();
      return Math.floor((e.clientY-r.top)*n/r.height)*n + Math.floor((e.clientX-r.left)*n/r.width);
    }
    function paint(length, position, selected) {
      let dirty = false;
      for (let i = 0; i < pixels.length; i++) {
        const p = i < length ? ND - 1 - position(i) : -1;
        const color = p < 0 ? palette[10] : palette[displayDigit(p)];
        if (pixels[i] === color) continue;
        pixels[i] = color;
        dirty = true;
      }
      if (dirty) { cells.putImageData(image, 0, 0); blit(); }
      marker.hidden = selected < 0;
      if (!marker.hidden) {
        marker.style.left = (selected % n)*100/n + '%';
        marker.style.top = (Math.floor(selected/n))*100/n + '%';
        marker.style.width = 100/n + '%';
      }
    }
    return { canvas, index, paint, resize };
  }
  const overview = raster('digitOverview'), zoom = raster('digitZoom');
  let ratio = 0;
  function fitGrids() {
    ratio = window.devicePixelRatio;
    const available = $('digitKey').getBoundingClientRect().width;
    if (!available) return;
    overview.resize(available, ratio);
    zoom.resize(available, ratio);
  }
  new ResizeObserver(fitGrids).observe($('digitKey'));
  const following = () => !!tour || S.mode === 'fall';
  function draw() {
    const active = floorFocus(S.rate);
    const auto = following();
    if (auto) {
      inspecting = false;
      block = blockOf(active);
    } else if (!inspecting) block = -1;
    overview.paint(count, start, block);
    detail.hidden = block < 0;
    if (detail.hidden) return;
    const first = start(block);
    zoom.paint(start(block + 1) - first, i => first + i, auto ? active - first : -1);
    const label = 'Floor Subcode ' + (block + 1);
    if (caption.textContent !== label) caption.textContent = label;
  }
  overview.canvas.onpointermove = e => {
    if (following()) return;
    const i = overview.index(e);
    inspecting = i >= 0 && i < count;
    block = inspecting ? i : -1;
    draw();
  };
  zoom.canvas.onpointermove = e => {
    const i = start(block) + zoom.index(e);
    zoom.canvas.title = i < start(block + 1) && ND - 1 - i >= cutoff ? 'Digit ' + (i+1).toLocaleString('en-US') + ' = ' + S.floor.digit(ND-1-i) : '';
  };
  map.onpointerleave = () => { inspecting = false; if (!following()) draw(); };
  return { update, get inspecting() { return inspecting; } };
}
