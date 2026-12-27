// Pointer capture keeps each thumb attached to its stick outside the ring.
function createTouchControls() {
  const coarse = matchMedia('(pointer: coarse), (hover: none) and (any-pointer: coarse)');
  const body = document.body, more = $('touchMore'), action = $('touchAction');
  function stick(id) {
    const pad = $(id), knob = pad.firstElementChild;
    const axis = { x: 0, y: 0 };
    let owner = null;
    function reset() {
      owner = null;
      axis.x = axis.y = 0;
      knob.style.transform = '';
      pad.classList.remove('active');
    }
    function move(e) {
      if (owner !== e.pointerId) return;
      const rect = pad.getBoundingClientRect(), radius = rect.width * .34;
      const x = e.clientX - rect.left - rect.width/2, y = e.clientY - rect.top - rect.height/2;
      const distance = Math.hypot(x,y) || 1, travel = Math.min(distance, radius);
      const strength = Math.max(0, (travel/radius - .1) / .9);
      axis.x = x / distance * strength;
      axis.y = y / distance * strength;
      knob.style.transform = 'translate(' + x / distance * travel + 'px,' + y / distance * travel + 'px)';
    }
    pad.onpointerdown = e => {
      if (owner !== null || panel || tour) return;
      owner = e.pointerId;
      pad.setPointerCapture(owner);
      pad.classList.add('active');
      move(e);
    };
    pad.onpointermove = move;
    pad.onpointerup = pad.onpointercancel = pad.onlostpointercapture = e => {
      if (e.pointerId === owner) reset();
    };
    return { axis, reset };
  }
  const move = stick('movePad'), look = stick('lookPad');
  let swipe = null;
  function reset() {
    swipe = null;
    move.reset(); look.reset();
  }
  function menu(open) {
    reset();
    body.classList.toggle('moreOpen', open);
    more.setAttribute('aria-expanded', String(open));
    more.textContent = open ? 'Done' : 'More';
    $('hud').scrollTop = 0;
  }
  function enable(on) {
    if (body.classList.contains('touch') === on) return;
    menu(false);
    body.classList.toggle('touch', on);
    drag = null;
    if (on && document.pointerLockElement) document.exitPointerLock();
  }
  enable(coarse.matches);
  coarse.addEventListener('change', e => enable(e.matches));
  addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') enable(true);
    else if (e.pointerType === 'mouse' && !coarse.matches && e.target === canvas) enable(false);
  }, true);
  addEventListener('blur', reset);
  addEventListener('resize', reset);
  document.addEventListener('visibilitychange', reset);
  more.onclick = () => menu(!body.classList.contains('moreOpen'));
  $('btns').addEventListener('click', e => {
    if (e.target !== more && e.target.closest('button') && body.classList.contains('moreOpen')) menu(false);
  }, true);
  function rotate(yaw, pitch) {
    S.yaw -= yaw;
    S.pitch = Math.max(-1.55, Math.min(1.55, S.pitch - pitch));
  }
  function turn(dt) {
    const {x,y} = look.axis;
    const amount = Math.hypot(x,y) * dt;
    if (amount) rotate(x * amount * 2.5, y * amount * 1.8);
  }
  // Direct taps use the same shelf hit test and range as the crosshair.
  canvas.addEventListener('pointerdown', e => {
    if (!body.classList.contains('touch') || panel || tour || swipe) return;
    swipe = { id:e.pointerId, x:e.clientX, y:e.clientY, moved:false };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (swipe?.id !== e.pointerId) return;
    const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
    if (!swipe.moved && Math.hypot(dx,dy) < 7) return;
    swipe.moved = true;
    rotate(dx * .004, dy * .004);
    swipe.x = e.clientX; swipe.y = e.clientY;
  });
  canvas.addEventListener('pointerup', e => {
    if (swipe?.id !== e.pointerId) return;
    const tap = !swipe.moved && Math.hypot(e.clientX - swipe.x, e.clientY - swipe.y) < 7;
    swipe = null;
    if (!tap || panel || tour) return;
    pick({ x:e.clientX / innerWidth * 2 - 1, y:1 - e.clientY / innerHeight * 2 });
    interact();
  });
  function cancelSwipe(e) { if (swipe?.id === e.pointerId) swipe = null; }
  canvas.addEventListener('pointercancel', cancelSwipe);
  canvas.addEventListener('lostpointercapture', cancelSwipe);
  action.onclick = () => {
    if (panel || tour) return;
    if (S.mode === 'fall') grab();
    else if (hover || target) interact();
    else if (S.mode === 'walk' && !S.air) S.crouched = !S.crouched;
  };
  function updateAction() {
    const text = S.mode === 'fall' ? 'Catch rail' : hover ? 'Open book' :
      ({ kiosk:'Order', slot:'Post book', bed:'Sleep' })[target] || (S.crouched ? 'Stand' : 'Crouch');
    if (text !== action.textContent) action.textContent = text;
    action.classList.toggle('primary', !!(hover || target));
  }
  return { get active() { return body.classList.contains('touch'); }, move:move.axis, turn, reset, updateAction };
}
