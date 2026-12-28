// Draws one frame of a reel on a canvas. The preview and the exported file both use this.
import { drawTransition } from './transitions.js';
import { joinAt, joinSecs, heldFor, isClip, lineAt, lines, total, wordPos, wordStart, words, sceneAt } from './timeline.js';
export { total, words };

export const FPS = 30;
export const SHAPES = { '9:16': [1080, 1920], '1:1': [1080, 1080], '16:9': [1920, 1080] };
// Areas where Reels and TikTok draw their own buttons, as fractions of the frame.
export const SAFE = { '9:16': { top: 0.1, bottom: 0.2, right: 0.14 }, '1:1': { top: 0.04, bottom: 0.06, right: 0.04 }, '16:9': { top: 0.05, bottom: 0.08, right: 0.04 } };
// 'Big type' fills the frame with the words themselves, so a scene needs no picture.
export const CAPTIONS = ['Big type', 'Karaoke', 'Pop', 'Box', 'Bar', 'Outline', 'Typewriter', 'Marker', 'Minimal'];
export const LOOKS = {
  Plain: 'none',
  Cinematic: 'contrast(1.12) saturate(0.82) brightness(0.9)',
  Clean: 'brightness(1.06) saturate(1.06)',
  Bold: 'contrast(1.2) saturate(1.35)',
  Vintage: 'sepia(0.38) contrast(0.95) saturate(0.9)'
};
export const ACCENTS = ['#74bcff', '#e8b84a', '#5ee0c1', '#ff7a59', '#ffffff'];
const MOTIONS = ['Zoom in', 'Pan right', 'Zoom out', 'Pan left'];
export const motionFor = i => MOTIONS[i % MOTIONS.length];
const FONT = 'Inter, system-ui, sans-serif';

// Captions are shown a few words at a time. Returns [[word, word, ...], ...]
export function chunks(text) {
  const out = []; let cur = [];
  for (const w of words(text)) {
    if (cur.length >= 4 || cur.join(' ').length + w.length > 18) { out.push(cur); cur = []; }
    cur.push(w);
  }
  if (cur.length) out.push(cur);
  return out;
}

const ease = p => 1 - Math.pow(1 - Math.min(1, Math.max(0, p)), 3);

// Fills the frame with a picture or a clip. Pictures drift slowly; clips have their own movement.
// `focus` (0 to 1) says which part to keep when the shape is cropped.
function drawPicture(ctx, W, H, source, s, p, alpha, still) {
  if (!source) return;
  let scale = still ? 1 : 1.1, dx = 0;
  if (!still) {
    if (s.motion === 'Zoom in') scale = 1 + 0.12 * p;
    else if (s.motion === 'Zoom out') scale = 1.12 - 0.12 * p;
    else if (s.motion === 'Pan right') dx = (p - 0.5) * 0.08;
    else if (s.motion === 'Pan left') dx = (0.5 - p) * 0.08;
  }
  const iw = source.videoWidth || source.naturalWidth || source.width, ih = source.videoHeight || source.naturalHeight || source.height;
  if (!iw || !ih) return;
  const k = Math.max(W / iw, H / ih) * scale, f = still ? s.focus ?? 0.5 : 0.5;
  ctx.globalAlpha = alpha;
  ctx.drawImage(source, (W - iw * k) * f + dx * W, (H - ih * k) * f, iw * k, ih * k);
  ctx.globalAlpha = 1;
}

// A scene without a picture gets one flat colour. Big type alternates ink and the accent;
// the other caption styles are drawn in white, so they always sit on ink.
const INK = '#15171c';
function wordScene(plan, i) {
  if (plan.caption !== 'Big type' || i % 2 === 0) return { bg: INK, fg: '#ffffff', hi: plan.accent };
  return { bg: plan.accent, fg: INK, hi: INK };
}

function wrap(ctx, text, maxW) {
  const lines = []; let cur = '';
  for (const w of words(text)) {
    const next = cur ? cur + ' ' + w : w;
    if (cur && ctx.measureText(next).width > maxW) { lines.push(cur); cur = w; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

function rounded(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h);
}

// Big type: the largest size at which the whole line fits inside the safe area.
function layoutBig(ctx, W, H, shape, text, low) {
  const u = Math.min(W, H) / 1080, safe = SAFE[shape];
  const side = Math.max(0.08, safe.right), maxW = W * (1 - 2 * side);
  const top = H * (safe.top + (low ? 0.2 : 0.03)), bottom = H * (1 - safe.bottom - 0.02);
  const all = words(text);
  let size, lines, lh;
  for (size = 190 * u; size > 44 * u; size -= 6 * u) {
    ctx.font = `800 ${size}px ${FONT}`; lh = size * 1.08;
    const space = ctx.measureText(' ').width; lines = [[]]; let lw = 0, wide = false;
    all.forEach((word, idx) => {
      const w = ctx.measureText(word).width; if (w > maxW) wide = true;
      if (lines[lines.length - 1].length && lw + space + w > maxW) { lines.push([]); lw = 0; }
      const line = lines[lines.length - 1], x = lw + (line.length ? space : 0);
      line.push({ word, idx, x, w }); lw = x + w;
    });
    if (!wide && lines.length * lh <= bottom - top && lines.length <= 7) break;
  }
  const h = lines.length * lh, y0 = top + (bottom - top - h) / 2;
  const width = Math.max(...lines.map(l => (l.length ? l[l.length - 1].x + l[l.length - 1].w : 0)));
  return { size, lh, lines, x: W * side, y0, n: all.length, box: { x: W * side, y: y0, w: width, h }, fits: width <= maxW + 1 && h <= bottom - top + 1 };
}

function drawBig(ctx, W, H, plan, line, title, i, lt, hasPicture) {
  if (!line.text.trim()) return;
  const L = layoutBig(ctx, W, H, plan.shape, line.text, title);
  const tone = hasPicture ? { fg: '#ffffff', hi: plan.accent } : wordScene(plan, i);
  const at = wordPos(line, lt, 0.7);
  ctx.font = `800 ${L.size}px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  if (hasPicture) { ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = L.size * 0.22; }
  L.lines.forEach((line, li) => {
    const y = L.y0 + li * L.lh + L.size * 0.86;
    for (const it of line) {
      const p = ease((at - it.idx) / 0.9 + 0.25), now = Math.floor(at) === it.idx && it.idx < L.n;
      ctx.globalAlpha = 0.24 + 0.76 * p;
      ctx.fillStyle = now ? tone.hi : tone.fg;
      ctx.fillText(it.word, L.x + it.x, y + (1 - p) * L.size * 0.1);
    }
  });
  ctx.globalAlpha = 1; ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
}

// Lays out one caption chunk and returns where each word goes plus the box the caption fills.
function layoutCaption(ctx, W, H, shape, style, chunk) {
  const u = Math.min(W, H) / 1080;
  const size = ({ Pop: 150, Minimal: 56, Typewriter: 68, Bar: 64 }[style] || 82) * u;
  const upper = style === 'Pop' || style === 'Outline';
  const weight = style === 'Minimal' ? 500 : 800;
  ctx.font = `${weight} ${size}px ${FONT}`;
  const safe = SAFE[shape];
  const maxW = W * (1 - 2 * safe.right - 0.06);
  const cx = W / 2;
  const space = ctx.measureText(' ').width;
  const lines = [[]]; let lw = 0;
  chunk.forEach((raw, idx) => {
    const word = upper ? raw.toUpperCase() : raw;
    const w = ctx.measureText(word).width;
    if (lines[lines.length - 1].length && lw + space + w > maxW) { lines.push([]); lw = 0; }
    lw += (lines[lines.length - 1].length ? space : 0) + w;
    lines[lines.length - 1].push({ word, w, idx });
  });
  const lh = size * 1.22;
  const blockH = lines.length * lh;
  const baseY = H * (1 - safe.bottom) - H * 0.07 - blockH;
  const placed = []; let boxW = 0;
  lines.forEach((line, li) => {
    const width = line.reduce((a, x) => a + x.w, 0) + space * (line.length - 1);
    boxW = Math.max(boxW, width);
    let x = cx - width / 2;
    for (const it of line) { placed.push({ ...it, x, y: baseY + li * lh + size }); x += it.w + space; }
  });
  const pad = size * 0.35;
  return { placed, size, weight, lh, box: { x: cx - boxW / 2 - pad, y: baseY - pad * 0.4, w: boxW + pad * 2, h: blockH + pad * 1.1 }, fits: boxW <= maxW + 1 && lines.length <= 2 };
}

function drawCaption(ctx, W, H, plan, line, lt) {
  const cs = chunks(line.text); if (!cs.length) return;
  const all = cs.flat(), at = wordPos(line, lt);
  // with the voice, a caption appears as its first word is said and leaves soon after the last
  if (line.times && (lt < line.times[0] - 0.12 || lt > line.times[all.length] + 0.6)) return;
  const wi = Math.max(0, Math.min(all.length - 1, Math.floor(at)));
  let seen = 0, ci = 0;
  for (; ci < cs.length; ci++) { if (wi < seen + cs[ci].length) break; seen += cs[ci].length; }
  ci = Math.min(ci, cs.length - 1);
  const active = wi - seen;
  const style = plan.caption, accent = plan.accent;
  const chunk = style === 'Pop' ? [cs[ci][Math.max(0, active)]] : cs[ci];
  const L = layoutCaption(ctx, W, H, plan.shape, style, chunk);
  const since = lt - wordStart(line, wi);
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.lineJoin = 'round';
  ctx.font = `${L.weight} ${L.size}px ${FONT}`;

  if (style === 'Box' || style === 'Bar') {
    ctx.fillStyle = style === 'Box' ? 'rgba(0,0,0,0.82)' : 'rgba(11,27,43,0.62)';
    if (style === 'Box') { rounded(ctx, L.box.x, L.box.y, L.box.w, L.box.h, L.size * 0.28); ctx.fill(); }
    else ctx.fillRect(0, L.box.y, W, L.box.h);
  }
  for (const it of L.placed) {
    const on = style === 'Pop' ? true : it.idx === active;
    if (style === 'Typewriter') {
      const chars = Math.floor((lt - wordStart(line, seen)) * 22);
      const before = L.placed.filter(p => p.idx < it.idx).reduce((a, p) => a + p.word.length + 1, 0);
      const show = Math.max(0, Math.min(it.word.length, chars - before));
      ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = L.size * 0.25;
      ctx.fillText(it.word.slice(0, show), it.x, it.y);
      ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
      continue;
    }
    if (style === 'Marker' && on) {
      ctx.fillStyle = accent; rounded(ctx, it.x - L.size * 0.12, it.y - L.size * 0.86, it.w + L.size * 0.24, L.size * 1.08, L.size * 0.14); ctx.fill();
    }
    if (style === 'Outline') {
      ctx.lineWidth = L.size * 0.07; ctx.strokeStyle = on ? accent : '#fff';
      ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = L.size * 0.2;
      ctx.strokeText(it.word, it.x, it.y); ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
      continue;
    }
    let scale = 1;
    if (style === 'Pop') scale = 0.7 + 0.3 * ease(since / 0.14);
    if (style === 'Karaoke' && on) scale = 1 + 0.06 * (1 - ease(since / 0.2));
    ctx.save();
    ctx.translate(it.x + it.w / 2, it.y - L.size * 0.35); ctx.scale(scale, scale); ctx.translate(-(it.x + it.w / 2), -(it.y - L.size * 0.35));
    if (style === 'Karaoke' || style === 'Pop') { ctx.lineWidth = L.size * 0.2; ctx.strokeStyle = '#000'; ctx.strokeText(it.word, it.x, it.y); }
    if (style === 'Minimal') { ctx.shadowColor = 'rgba(0,0,0,0.75)'; ctx.shadowBlur = L.size * 0.3; }
    ctx.fillStyle = style === 'Marker' && on ? '#0b1b2b' : (on && style !== 'Minimal' && style !== 'Box' && style !== 'Bar') || (on && (style === 'Box' || style === 'Bar')) ? accent : '#fff';
    if (style === 'Marker' && !on) { ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = L.size * 0.25; }
    ctx.fillText(it.word, it.x, it.y);
    ctx.restore();
  }
}

function drawHeader(ctx, W, H, plan, s, i, lt, tone) {
  const u = Math.min(W, H) / 1080;
  const safe = SAFE[plan.shape];
  let y = H * safe.top;
  if (plan.handle) {
    const r = 34 * u, x = 56 * u;
    ctx.fillStyle = tone.hi; ctx.beginPath(); ctx.arc(x + r, y + r, r, 0, Math.PI * 2); ctx.fill();
    ctx.font = `700 ${34 * u}px ${FONT}`; ctx.fillStyle = tone.fg; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    if (tone.fg !== INK) { ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 10 * u; }
    ctx.fillText('@' + plan.handle.replace(/^@/, ''), x + r * 2 + 18 * u, y + r);
    ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
    y += r * 2 + 44 * u;
  }
  if (!s.title) return;
  const a = ease(lt / 0.35);
  ctx.globalAlpha = a;
  ctx.font = `700 ${78 * u}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  const lines = wrap(ctx, s.title, W * 0.82).slice(0, 3);
  if (tone.fg !== INK) { ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 18 * u; } ctx.fillStyle = tone.fg;
  lines.forEach((line, li) => ctx.fillText(line, W / 2, y + 78 * u + li * 94 * u + (1 - a) * 20 * u));
  ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
  ctx.fillStyle = tone.hi;
  rounded(ctx, W / 2 - 74 * u * a, y + 78 * u + (lines.length - 1) * 94 * u + 36 * u, 148 * u * a, 8 * u, 4 * u); ctx.fill();
  ctx.globalAlpha = 1;
}

// --- text boxes: free words placed anywhere, for as long as you like ---
export const FONTS = {
  Clean: s => `700 ${s}px ${FONT}`,
  Serif: s => `italic 500 ${s}px "Playfair Display", Georgia, serif`,
  Hand: s => `600 ${s}px Caveat, ${FONT}`
};
export const PAPERS = [['#ffffff', null], ['#222222', '#ffffff'], ['#ffffff', '#222222'], ['#33464f', '#b5dcec'], ['#3a2c12', '#f2d27a']]; // [words, box]
export function layoutBox(ctx, W, H, b) {
  const u = Math.min(W, H) / 1080, size = b.size * u, pad = size * (b.bg ? 0.55 : 0.2), maxW = W * 0.8 - pad * 2;
  ctx.font = FONTS[b.font](size);
  const rows = b.text.split('\n').flatMap(l => (l.trim() ? wrap(ctx, l, maxW) : [''])), lh = size * (b.font === 'Clean' ? 1.22 : 1.14);
  const w = Math.max(size, ...rows.map(r => ctx.measureText(r).width)) + pad * 2, h = rows.length * lh + pad * 1.5;
  return { rows, size, lh, w, h, x: b.x * W - w / 2, y: b.y * H - h / 2, pad };
}
export const boxShows = (b, t, dur) => t >= b.from && t < (b.to ?? dur + 1);
function drawBox(ctx, W, H, b, t, dur) {
  if (!b.text.trim() || !boxShows(b, t, dur)) return;
  const L = layoutBox(ctx, W, H, b);
  ctx.globalAlpha = b.from > 0 ? ease((t - b.from) / 0.25) : 1;
  if (b.bg) { ctx.fillStyle = b.bg; ctx.fillRect(L.x, L.y, L.w, L.h); } else { ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = L.size * 0.25; }
  ctx.fillStyle = b.color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  L.rows.forEach((r, i) => ctx.fillText(r, L.x + L.w / 2, L.y + L.pad * 0.75 + (i + 0.52) * L.lh));
  ctx.globalAlpha = 1; ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
}

// Two spare canvases per output, so each side of a transition is painted and graded once.
const spare = new WeakMap();
function layers(canvas) {
  let two = spare.get(canvas); if (!two) { two = [0, 1].map(() => document.createElement('canvas')); spare.set(canvas, two); }
  for (const c of two) if (c.width !== canvas.width || c.height !== canvas.height) { c.width = canvas.width; c.height = canvas.height; }
  return two;
}

// Draws the frame for time t (seconds). media maps id -> image or clip.
// A clip's current picture comes in through `frames`: { [scene id]: anything drawable }.
export function drawFrame(ctx, plan, media, t, frames = {}) {
  const { width: W, height: H } = ctx.canvas;
  const { i, s, lt, start } = sceneAt(plan, t), line = lineAt(plan, i), said = t - line.start;
  const shot = x => { const m = media[x.media]; return isClip(m) ? frames[x.id] || m.poster : m; };
  const filter = LOOKS[plan.look] || 'none', img = shot(s), clip = isClip(media[s.media]);
  // one scene's picture, or its flat colour, filling the frame
  const paint = (c, k, at) => {
    const x = plan.scenes[k], pic = shot(x);
    if (!pic) { c.fillStyle = wordScene(plan, k).bg; c.fillRect(0, 0, W, H); return; }
    c.fillStyle = INK; c.fillRect(0, 0, W, H);
    if ('filter' in c) c.filter = filter;
    drawPicture(c, W, H, pic, x, at / x.dur, 1, isClip(media[x.media]));
    if ('filter' in c) c.filter = 'none';
  };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; if ('filter' in ctx) ctx.filter = 'none';
  const bare = k => !shot(plan.scenes[k]), j = joinAt(plan, t);
  if (s.via === 'Fade' && i && bare(i) && bare(i - 1) && lt < 0.32) {
    // between two words-only scenes the new colour rises over the last one, like a page turning
    const up = ease(lt / 0.32); paint(ctx, i - 1, 0);
    ctx.fillStyle = wordScene(plan, i).bg; ctx.fillRect(0, H * (1 - up), W, H * up);
  } else if (j && !(plan.scenes[j.to].via === 'Fade' && bare(j.to) && bare(j.to - 1))) {
    const [A, B] = layers(ctx.canvas), a = plan.scenes[j.to - 1];
    paint(A.getContext('2d'), j.to - 1, t - j.at + a.dur); paint(B.getContext('2d'), j.to, t - j.at);
    drawTransition(ctx, plan.scenes[j.to].via, A, B, j.p, joinSecs(plan, j.to));
  } else paint(ctx, i, t - start);
  if ('filter' in ctx) ctx.filter = 'none';
  const big = plan.caption === 'Big type';
  if (img && big && line.text.trim()) { ctx.fillStyle = 'rgba(0,0,0,0.38)'; ctx.fillRect(0, 0, W, H); }
  // scrims keep text readable over any picture
  const head = plan.scenes[line.first], title = !!head.title;
  if (img && (!clip || title || plan.handle)) {
    const top = ctx.createLinearGradient(0, 0, 0, H * 0.34);
    top.addColorStop(0, 'rgba(0,0,0,0.55)'); top.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = top; ctx.fillRect(0, 0, W, H * 0.34);
  }
  // footage is shaded less than pictures, and only while there are words over it
  if (img && (!clip || line.text.trim())) {
    const bot = ctx.createLinearGradient(0, H * 0.5, 0, H);
    bot.addColorStop(0, 'rgba(0,0,0,0)'); bot.addColorStop(1, `rgba(0,0,0,${clip ? 0.35 : 0.6})`);
    ctx.fillStyle = bot; ctx.fillRect(0, H * 0.5, W, H * 0.5);
  }
  if (img && plan.look === 'Cinematic') {
    const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.5)');
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  }
  // the title stays up for the whole line, even when the line runs across several cuts
  drawHeader(ctx, W, H, plan, head, i, said, img ? { fg: '#ffffff', hi: plan.accent } : wordScene(plan, i));
  if (big) drawBig(ctx, W, H, plan, line, title, i, said, !!img); else drawCaption(ctx, W, H, plan, line, said);
  const dur = total(plan); for (const b of plan.boxes || []) drawBox(ctx, W, H, b, t, dur);
}

// The checks Studio can really measure in a browser. Each returns { name, ok, note }.
export function runChecks(plan, media, credits, voice = null, delay = 0) {
  const [W, H] = SHAPES[plan.shape];
  const c = document.createElement('canvas').getContext('2d');
  const safe = SAFE[plan.shape], big = plan.caption === 'Big type';
  const list = a => (a.length > 6 ? a.slice(0, 6).join(', ') + ` and ${a.length - 6} more` : a.join(', '));
  const noPic = plan.scenes.map((s, i) => (media[s.media] ? 0 : i + 1)).filter(Boolean);
  let clear = true, fits = true; const fast = [], slow = [], held = [];
  for (const l of lines(plan)) {
    if (big) {
      const L = layoutBig(c, W, H, plan.shape, l.text, !!plan.scenes[l.first].title);
      if (!L.fits) fits = false;
      if (L.box.x + L.box.w > W * (1 - safe.right) + 1 || L.box.y + L.box.h > H * (1 - safe.bottom) || L.box.y < H * safe.top) clear = false;
    } else for (const ch of chunks(l.text)) {
      const L = layoutCaption(c, W, H, plan.shape, plan.caption, plan.caption === 'Pop' ? [ch.reduce((a, b) => (b.length > a.length ? b : a))] : ch);
      if (!L.fits) fits = false;
      if (L.box.x < 0 || L.box.x + L.box.w > W * (1 - safe.right) || L.box.y + L.box.h > H * (1 - safe.bottom) || L.box.y < H * safe.top) clear = false;
    }
    if (!l.times && words(l.text).length / l.dur > 4.2) fast.push(l.first + 1);
  }
  for (const b of plan.boxes || []) {
    if (!b.text.trim()) continue; const L = layoutBox(c, W, H, b);
    if (L.x < 0 || L.x + L.w > W || L.h > H * 0.8) fits = false;
    if (L.y < H * safe.top * 0.6 || L.y + L.h > H * (1 - safe.bottom)) clear = false;
  }
  plan.scenes.forEach((s, i) => {
    const m = media[s.media];
    if (isClip(m)) { if (heldFor(s, m) > 0.05) held.push(i + 1); } else if (m && s.dur > 5.5) slow.push(i + 1);
  });
  const free = plan.scenes.map(s => s.media).filter(id => credits[id]), clips = plan.scenes.some(s => isClip(media[s.media])), secs = total(plan);
  const over = voice ? Math.round((voice.dur + delay - secs) * 10) / 10 : 0;
  return [
    big && noPic.length
      ? { name: 'Every scene fills the frame', ok: true, note: noPic.length === plan.scenes.length ? 'Words only, set in large type.' : `Scene ${list(noPic)}: words only, set in large type.` }
      : { name: 'Every scene has a picture', ok: !noPic.length, note: noPic.length ? `Scene ${list(noPic)}: plain backdrop. Big type looks better without pictures.` : '' },
    { name: 'Every caption fits on the frame', ok: fits, note: fits ? '' : 'Some words run off the frame. Try a smaller size or another caption style.' },
    { name: 'Clear of app buttons', ok: clear, note: clear ? '' : 'Some words reach into the strips where apps draw their buttons.' },
    { name: 'Each line has time to be read', ok: !fast.length, note: fast.length ? `Scene ${list(fast)}: goes by quickly. Give it longer or trim the line.` : '' },
    clips
      ? { name: 'Every clip lasts its whole scene', ok: !held.length, note: held.length ? `Scene ${list(held)}: the clip ends early, so its last frame is held.` : '' }
      : { name: 'No picture is held too long', ok: !slow.length, note: slow.length ? `Scene ${list(slow)}: one picture for over 5.5 s.` : '' },
    ...(voice ? [{ name: 'The voice fits the video', ok: over <= 0.05, note: over > 0.05 ? `The voice runs ${over} s past the end. Match the cuts to it under Sound.` : '' }] : []),
    ...(secs > 180 ? [{ name: 'Under 3 minutes', ok: false, note: 'Many apps only recommend short videos of up to 3 minutes.' }] : []),
    { name: 'Credits written for all free media', ok: true, note: free.length ? `${new Set(free).size} credited in credits.txt.` : 'No free media used.' }
  ];
}

const pad = (n, w = 2) => String(n).padStart(w, '0');
const stamp = t => `${pad(Math.floor(t / 3600))}:${pad(Math.floor(t / 60) % 60)}:${pad(Math.floor(t) % 60)},${pad(Math.round((t % 1) * 1000) % 1000, 3)}`;
export function srt(plan) {
  let n = 0; const out = [];
  for (const l of lines(plan)) {
    let seen = 0; const cs = chunks(l.text);
    cs.forEach((ch, k) => {
      const a = l.start + wordStart(l, seen); seen += ch.length;
      const b = k < cs.length - 1 ? l.start + wordStart(l, seen) : l.times ? Math.min(l.start + l.dur, l.start + l.times[seen] + 0.3) : l.start + l.dur;
      out.push(`${++n}\n${stamp(a)} --> ${stamp(b)}\n${ch.join(' ')}\n`);
    });
  }
  return out.join('\n');
}

export async function loadFonts() {
  try { await Promise.all(['800 64px Inter', '700 64px Inter', '500 64px Inter', ...Object.values(FONTS).map(f => f(64))].map(f => document.fonts.load(f))); } catch { /* falls back to the system font */ }
}
