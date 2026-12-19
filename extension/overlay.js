// Runs inside the page you are looking at, only when you ask for it from the Studio popup.
// It adds a layer on top of the page: drawing, blurring, a spotlight and click rings.
// It reads nothing, sends nothing and stores nothing.

(() => {
  const ID = 'studio-companion-layer';
  if (window.__studioCompanion) { window.__studioCompanion.handle(window.__studioCompanionMessage); return; }

  const state = { tool: null, colour: '#e8b84a', drawing: false, clicks: false, spotlight: false, pointer: { x: -1, y: -1 } };

  const layer = document.createElement('div');
  layer.id = ID;
  Object.assign(layer.style, {
    position: 'fixed', inset: '0', zIndex: '2147483647', pointerEvents: 'none'
  });

  const canvas = document.createElement('canvas');
  Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%' });
  layer.appendChild(canvas);
  const ctx = canvas.getContext('2d');

  const size = () => {
    const r = window.devicePixelRatio || 1;
    const w = window.innerWidth, h = window.innerHeight;
    const saved = canvas.width ? ctx.getImageData(0, 0, canvas.width, canvas.height) : null;
    canvas.width = w * r; canvas.height = h * r;
    ctx.setTransform(r, 0, 0, r, 0, 0);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (saved) ctx.putImageData(saved, 0, 0);
  };
  window.addEventListener('resize', size);

  // Drawing: pen, arrow, box, and a blur brush that frosts a rectangle of the page.
  let from = null, snapshot = null;
  const point = e => ({ x: e.clientX, y: e.clientY });

  const down = e => {
    if (!state.tool) return;
    state.drawing = true;
    from = point(e);
    snapshot = ctx.getImageData(0, 0, canvas.width, canvas.height);
    if (state.tool === 'pen') { ctx.beginPath(); ctx.moveTo(from.x, from.y); }
    e.preventDefault();
  };

  const move = e => {
    state.pointer = point(e);
    if (state.spotlight) paintSpotlight();
    if (!state.drawing || !state.tool) return;
    const to = point(e);
    ctx.strokeStyle = state.colour; ctx.fillStyle = state.colour; ctx.lineWidth = 4;
    if (state.tool === 'pen') { ctx.lineTo(to.x, to.y); ctx.stroke(); return; }
    if (snapshot) ctx.putImageData(snapshot, 0, 0);
    if (state.tool === 'box') ctx.strokeRect(from.x, from.y, to.x - from.x, to.y - from.y);
    if (state.tool === 'arrow') arrow(from, to);
    if (state.tool === 'blur') frost(from, to);
  };

  const up = () => { state.drawing = false; from = null; snapshot = null; };

  function arrow(a, b) {
    const head = 14, angle = Math.atan2(b.y - a.y, b.x - a.x);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - head * Math.cos(angle - Math.PI / 7), b.y - head * Math.sin(angle - Math.PI / 7));
    ctx.lineTo(b.x - head * Math.cos(angle + Math.PI / 7), b.y - head * Math.sin(angle + Math.PI / 7));
    ctx.closePath(); ctx.fill();
  }

  // A frosted rectangle: opaque bands, so whatever is under it cannot be read back from the video.
  function frost(a, b) {
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
    ctx.save();
    ctx.fillStyle = 'rgba(226,226,226,0.98)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(190,190,190,0.9)';
    for (let i = 0; i < h; i += 7) ctx.fillRect(x, y + i, w, 3);
    ctx.restore();
  }

  // Spotlight: everything dims except a circle around the pointer.
  let spotFrame = null;
  function paintSpotlight() {
    if (spotFrame) return;
    spotFrame = requestAnimationFrame(() => {
      spotFrame = null;
      if (!state.spotlight) return;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);
      ctx.globalCompositeOperation = 'destination-out';
      const g = ctx.createRadialGradient(state.pointer.x, state.pointer.y, 0, state.pointer.x, state.pointer.y, 160);
      g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.75, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(state.pointer.x, state.pointer.y, 160, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });
  }

  // Click rings: a ring where you clicked, so a viewer can follow the pointer.
  const ring = e => {
    if (!state.clicks) return;
    const r = document.createElement('div');
    Object.assign(r.style, {
      position: 'fixed', left: `${e.clientX - 22}px`, top: `${e.clientY - 22}px`,
      width: '44px', height: '44px', borderRadius: '50%',
      border: '3px solid #e8b84a', pointerEvents: 'none', zIndex: '2147483647',
      transition: 'transform .45s ease-out, opacity .45s ease-out', opacity: '1'
    });
    layer.appendChild(r);
    requestAnimationFrame(() => { r.style.transform = 'scale(1.9)'; r.style.opacity = '0'; });
    setTimeout(() => r.remove(), 500);
  };

  const pointerEvents = () => { layer.style.pointerEvents = state.tool ? 'auto' : 'none'; };

  const api = {
    handle(message) {
      if (!message) return;
      const { kind, value } = message;
      // Drawing and the spotlight share one canvas, so only one of them can be on.
      if (kind === 'tool') {
        state.tool = state.tool === value ? null : value;
        if (state.tool && state.spotlight) { state.spotlight = false; ctx.clearRect(0, 0, window.innerWidth, window.innerHeight); }
        pointerEvents();
      }
      if (kind === 'colour') state.colour = value;
      if (kind === 'clicks') state.clicks = value;
      if (kind === 'spotlight') {
        state.spotlight = value === 'toggle' ? !state.spotlight : value;
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        if (state.spotlight) { state.tool = null; pointerEvents(); paintSpotlight(); }
      }
      if (kind === 'clear') ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      if (kind === 'off') api.remove();
    },
    remove() {
      window.removeEventListener('resize', size);
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('click', ring, true);
      layer.remove();
      delete window.__studioCompanion;
    },
    state
  };

  layer.addEventListener('pointerdown', down);
  layer.addEventListener('pointermove', move);
  layer.addEventListener('pointerup', up);
  layer.addEventListener('pointerleave', up);
  window.addEventListener('pointermove', move, true);
  window.addEventListener('click', ring, true);

  document.documentElement.appendChild(layer);
  size();
  window.__studioCompanion = api;
  api.handle(window.__studioCompanionMessage);
})();
