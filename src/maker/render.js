// Draws a reel frame by frame on a canvas and exports it as a video file.
// Everything here runs in the visitor's browser; nothing is uploaded.
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';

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

export const total = plan => plan.scenes.reduce((a, s) => a + s.dur, 0);
export const words = text => text.trim().split(/\s+/).filter(Boolean);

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

function sceneAt(plan, t) {
  let start = 0;
  for (let i = 0; i < plan.scenes.length; i++) {
    const s = plan.scenes[i];
    if (t < start + s.dur || i === plan.scenes.length - 1) return { i, s, lt: Math.max(0, t - start) };
    start += s.dur;
  }
}

const ease = p => 1 - Math.pow(1 - Math.min(1, Math.max(0, p)), 3);

function drawPicture(ctx, W, H, img, motion, p, alpha) {
  if (!img) return;
  const source = img.video || img;
  let scale = 1.1, dx = 0;
  if (motion === 'Zoom in') scale = 1 + 0.12 * p;
  else if (motion === 'Zoom out') scale = 1.12 - 0.12 * p;
  else if (motion === 'Pan right') dx = (p - 0.5) * 0.08;
  else if (motion === 'Pan left') dx = (0.5 - p) * 0.08;
  const iw = source.videoWidth || source.naturalWidth || source.width, ih = source.videoHeight || source.naturalHeight || source.height;
  const k = Math.max(W / iw, H / ih) * scale;
  ctx.globalAlpha = alpha;
  ctx.drawImage(source, (W - iw * k) / 2 + dx * W, (H - ih * k) / 2, iw * k, ih * k);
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

function drawBig(ctx, W, H, plan, s, i, lt, hasPicture) {
  if (!s.text.trim()) return;
  const L = layoutBig(ctx, W, H, plan.shape, s.text, !!s.title);
  const tone = hasPicture ? { fg: '#ffffff', hi: plan.accent } : wordScene(plan, i);
  const speak = Math.max(0.5, s.dur - 0.7), at = (lt / speak) * L.n;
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

function drawCaption(ctx, W, H, plan, s, lt) {
  const cs = chunks(s.text); if (!cs.length) return;
  const all = cs.flat();
  const speak = Math.max(0.6, s.dur - 0.35);
  const wi = Math.min(all.length - 1, Math.floor((lt / speak) * all.length));
  let seen = 0, ci = 0;
  for (; ci < cs.length; ci++) { if (wi < seen + cs[ci].length) break; seen += cs[ci].length; }
  ci = Math.min(ci, cs.length - 1);
  const active = wi - seen;
  const style = plan.caption, accent = plan.accent;
  const chunk = style === 'Pop' ? [cs[ci][Math.max(0, active)]] : cs[ci];
  const L = layoutCaption(ctx, W, H, plan.shape, style, chunk);
  const wordStart = (wi / all.length) * speak, since = lt - wordStart;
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
      const chars = Math.floor((lt - (seen / all.length) * speak) * 22);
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

// Draws the frame for time t (seconds). media maps id -> image.
export function drawFrame(ctx, plan, media, t) {
  const [W, H] = SHAPES[plan.shape];
  const { i, s, lt } = sceneAt(plan, t);
  const p = lt / s.dur;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1; ctx.filter = 'none';
  ctx.fillStyle = '#0b1b2b'; ctx.fillRect(0, 0, W, H);
  const img = media[s.media];
  const filter = LOOKS[plan.look] || 'none';
  if ('filter' in ctx) ctx.filter = filter;
  if (img) drawPicture(ctx, W, H, img, s.motion, p, 1);
  else {
    if ('filter' in ctx) ctx.filter = 'none';
    // the new colour rises over the last one, so the cut reads as a page turning
    const up = i > 0 && !media[plan.scenes[i - 1].media] ? ease(lt / 0.32) : 1;
    ctx.fillStyle = up < 1 ? wordScene(plan, i - 1).bg : wordScene(plan, i).bg; ctx.fillRect(0, 0, W, H);
    if (up < 1) { ctx.fillStyle = wordScene(plan, i).bg; ctx.fillRect(0, H * (1 - up), W, H * up); }
  }
  // short crossfade from the previous scene
  if (i > 0 && lt < 0.3) {
    const prev = plan.scenes[i - 1], pi = media[prev.media];
    if (pi) drawPicture(ctx, W, H, pi, prev.motion, 1, 1 - lt / 0.3);
  }
  if ('filter' in ctx) ctx.filter = 'none';
  const big = plan.caption === 'Big type';
  if (img && big) { ctx.fillStyle = 'rgba(0,0,0,0.38)'; ctx.fillRect(0, 0, W, H); }
  // scrims keep text readable over any picture
  if (img) {
  const top = ctx.createLinearGradient(0, 0, 0, H * 0.34);
  top.addColorStop(0, 'rgba(0,0,0,0.55)'); top.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = top; ctx.fillRect(0, 0, W, H * 0.34);
  const bot = ctx.createLinearGradient(0, H * 0.5, 0, H);
  bot.addColorStop(0, 'rgba(0,0,0,0)'); bot.addColorStop(1, 'rgba(0,0,0,0.6)');
  ctx.fillStyle = bot; ctx.fillRect(0, H * 0.5, W, H * 0.5);
  if (plan.look === 'Cinematic') {
    const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.5)');
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  }
  }
  drawHeader(ctx, W, H, plan, s, i, lt, img ? { fg: '#ffffff', hi: plan.accent } : wordScene(plan, i));
  if (big) drawBig(ctx, W, H, plan, s, i, lt, !!img); else drawCaption(ctx, W, H, plan, s, lt);
}

// The checks Studio can really measure in a browser. Each returns { name, ok, note }.
export function runChecks(plan, media, credits) {
  const [W, H] = SHAPES[plan.shape];
  const c = document.createElement('canvas').getContext('2d');
  const safe = SAFE[plan.shape];
  const noPic = plan.scenes.map((s, i) => (media[s.media] ? 0 : i + 1)).filter(Boolean);
  let clear = true, fits = true; const fast = [], slow = [];
  const big = plan.caption === 'Big type';
  plan.scenes.forEach((s, i) => {
    if (big) {
      const L = layoutBig(c, W, H, plan.shape, s.text, !!s.title);
      if (!L.fits) fits = false;
      if (L.box.x + L.box.w > W * (1 - safe.right) + 1 || L.box.y + L.box.h > H * (1 - safe.bottom) || L.box.y < H * safe.top) clear = false;
    } else for (const ch of chunks(s.text)) {
      const L = layoutCaption(c, W, H, plan.shape, plan.caption, plan.caption === 'Pop' ? [ch.reduce((a, b) => (b.length > a.length ? b : a))] : ch);
      if (!L.fits) fits = false;
      if (L.box.x < 0 || L.box.x + L.box.w > W * (1 - safe.right) || L.box.y + L.box.h > H * (1 - safe.bottom) || L.box.y < H * safe.top) clear = false;
    }
    const n = words(s.text).length;
    if (n / s.dur > 4.2) fast.push(i + 1);
    if (s.dur > 5.5) slow.push(i + 1);
  });
  const free = plan.scenes.map(s => s.media).filter(id => credits[id]);
  return [
    big && noPic.length
      ? { name: 'Every scene fills the frame', ok: true, note: noPic.length === plan.scenes.length ? 'Words only, set in large type.' : `Scene ${noPic.join(', ')} is words only, set in large type.` }
      : { name: 'Every scene has a picture', ok: !noPic.length, note: noPic.length ? `Scene ${noPic.join(', ')} uses a plain backdrop. Big type looks better without pictures.` : '' },
    { name: 'Every caption fits on the frame', ok: fits, note: fits ? '' : 'A word is too long for this caption style. Try another style.' },
    { name: 'Clear of app buttons', ok: clear, note: clear ? '' : 'A caption reaches into the strips where apps draw their buttons.' },
    { name: 'Each line has time to be read', ok: !fast.length, note: fast.length ? `Scene ${fast.join(', ')} goes by quickly. Give it longer or trim the line.` : '' },
    { name: 'No picture is held too long', ok: !slow.length, note: slow.length ? `Scene ${slow.join(', ')} holds one picture for over 5.5 s.` : '' },
    { name: 'Credits written for all free media', ok: true, note: free.length ? `${new Set(free).size} credited in credits.txt.` : 'No free media used.' }
  ];
}

const pad = (n, w = 2) => String(n).padStart(w, '0');
const stamp = t => `${pad(Math.floor(t / 3600))}:${pad(Math.floor(t / 60) % 60)}:${pad(Math.floor(t) % 60)},${pad(Math.round((t % 1) * 1000) % 1000, 3)}`;
export function srt(plan) {
  let t = 0, n = 0; const out = [];
  for (const s of plan.scenes) {
    const cs = chunks(s.text), all = cs.flat().length || 1, speak = Math.max(0.6, s.dur - 0.35);
    let seen = 0;
    cs.forEach((ch, k) => {
      const a = t + (seen / all) * speak; seen += ch.length;
      const b = k === cs.length - 1 ? t + s.dur : t + (seen / all) * speak;
      out.push(`${++n}\n${stamp(a)} --> ${stamp(b)}\n${ch.join(' ')}\n`);
    });
    t += s.dur;
  }
  return out.join('\n');
}

export async function loadFonts() {
  try { await Promise.all(['800 64px Inter', '700 64px Inter', '500 64px Inter'].map(f => document.fonts.load(f))); } catch { /* falls back to the system font */ }
}

// Renders the whole reel to a video file. Returns { blob, ext }.
function sceneTimeAt(plan, t) {
  let elapsed = 0;
  for (const s of plan.scenes) {
    if (t < elapsed + s.dur) return { scene: s, local: t - elapsed };
    elapsed += s.dur;
  }
  const last = plan.scenes[plan.scenes.length - 1];
  return { scene: last, local: last?.dur || 0 };
}

async function syncExportVideo(plan, media, t) {
  const { scene, local } = sceneTimeAt(plan, t);
  const item = media[scene?.media];
  if (!item?.video) return;
  const video = item.video;
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : scene.dur;
  const target = Math.max(0, Math.min(duration - 0.04, local % duration));
  if (Math.abs(video.currentTime - target) < 0.025 && video.readyState >= 2) return;
  await new Promise((resolve, reject) => {
    const done = () => { cleanup(); resolve(); };
    const fail = () => { cleanup(); reject(new Error('A video clip could not be decoded. Try a different file format.')); };
    const cleanup = () => { video.removeEventListener('seeked', done); video.removeEventListener('error', fail); };
    video.addEventListener('seeked', done, { once: true });
    video.addEventListener('error', fail, { once: true });
    video.currentTime = target;
    if (video.readyState >= 2 && Math.abs(video.currentTime - target) < 0.025) done();
  });
}

// Renders the whole reel to a video file. Returns { blob, ext }.

async function exportVideoWithAudio(plan, media, canvas, ctx, onProgress, signal, audio) {
  if (!canvas.captureStream || !('MediaRecorder' in window)) throw new Error('Audio export needs a browser with MediaRecorder and canvas capture. Try the latest Chrome, Edge or Safari.');
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) throw new Error('This browser cannot mix audio. Try a current Chrome, Edge or Safari.');
  const audioContext = new AudioCtx();
  await audioContext.resume();
  const destination = audioContext.createMediaStreamDestination();
  const voiceGain = audioContext.createGain(); voiceGain.gain.value = Number(audio.voiceVolume ?? 1); voiceGain.connect(destination);
  const musicGain = audioContext.createGain(); musicGain.gain.value = Number(audio.musicVolume ?? 0.18); musicGain.connect(destination);
  const voiceAnalyser = audioContext.createAnalyser(); voiceAnalyser.fftSize = 512; voiceGain.connect(voiceAnalyser);
  const voiceSamples = new Uint8Array(voiceAnalyser.fftSize);
  const clipGains = new Map(), sources = [], renderMedia = { ...media };
  let exportStream = null, recorder = null;
  const decode = async asset => audioContext.decodeAudioData(await asset.blob.arrayBuffer());
  try {
    if (audio.voice) { const source = audioContext.createBufferSource(); source.buffer = await decode(audio.voice); source.connect(voiceGain); sources.push(source); }
    if (audio.music) { const source = audioContext.createBufferSource(); source.buffer = await decode(audio.music); source.loop = true; source.connect(musicGain); sources.push(source); }
    for (const [id, item] of Object.entries(media)) {
      if (!item?.video) continue;
      const video = document.createElement('video');
      video.src = item.src; video.preload = 'auto'; video.playsInline = true; video.loop = true; video.muted = false;
      await new Promise((resolve, reject) => { video.onloadeddata = resolve; video.onerror = () => reject(new Error('A video clip could not be prepared for audio export.')); });
      renderMedia[id] = { ...item, video };
      const source = audioContext.createMediaElementSource(video), gain = audioContext.createGain();
      gain.gain.value = 0; source.connect(gain); gain.connect(destination); clipGains.set(video, gain);
    }
    const canvasStream = canvas.captureStream(FPS);
    exportStream = new MediaStream([...canvasStream.getVideoTracks(), ...destination.stream.getAudioTracks()]);
    const types = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/mp4'];
    const mimeType = types.find(t => MediaRecorder.isTypeSupported(t)) || '';
    recorder = new MediaRecorder(exportStream, mimeType ? { mimeType, videoBitsPerSecond: 6_000_000, audioBitsPerSecond: 192_000 } : { videoBitsPerSecond: 6_000_000 });
    const parts = []; recorder.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
    const stopped = new Promise(resolve => { recorder.onstop = resolve; });
    recorder.start(250);
    const startAt = audioContext.currentTime + 0.08;
    sources.forEach(source => source.start(startAt));
    const dur = total(plan), t0 = performance.now();
    let activeVideo = null, lastScene = null;
    await new Promise((resolve, reject) => {
      const tick = async () => {
        if (signal?.aborted) { recorder.stop(); reject(new DOMException('Stopped', 'AbortError')); return; }
        const t = Math.min((performance.now() - t0) / 1000, dur - 1 / FPS);
        const { scene, local } = sceneTimeAt(plan, t);
        if (scene !== lastScene) {
          if (activeVideo) { activeVideo.pause(); clipGains.get(activeVideo)?.gain.setTargetAtTime(0, audioContext.currentTime, 0.025); }
          const nextVideo = renderMedia[scene?.media]?.video || null;
          if (nextVideo) {
            const d = Number.isFinite(nextVideo.duration) && nextVideo.duration > 0 ? nextVideo.duration : scene.dur;
            nextVideo.currentTime = Math.max(0, local % d);
            clipGains.get(nextVideo)?.gain.setTargetAtTime(Number(audio.clipVolume ?? 0.65), audioContext.currentTime, 0.025);
            try { await nextVideo.play(); } catch { /* browser may block playback of a silent clip */ }
          }
          activeVideo = nextVideo; lastScene = scene;
        }
        drawFrame(ctx, plan, renderMedia, t);
        if (audio.music && audio.voice) {
          voiceAnalyser.getByteTimeDomainData(voiceSamples);
          let energy = 0; for (const sample of voiceSamples) { const v = (sample - 128) / 128; energy += v * v; }
          const speaking = Math.sqrt(energy / voiceSamples.length) > 0.025;
          musicGain.gain.setTargetAtTime(Number(audio.musicVolume ?? 0.18) * (speaking ? 0.28 : 1), audioContext.currentTime, 0.16);
        }
        onProgress?.(Math.min(1, t / dur));
        if (t >= dur) resolve(); else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    if (activeVideo) activeVideo.pause();
    recorder.stop(); await stopped;
    exportStream.getTracks().forEach(track => track.stop());
    return { blob: new Blob(parts, { type: recorder.mimeType || 'video/webm' }), ext: (recorder.mimeType || '').includes('mp4') ? 'mp4' : 'webm' };
  } finally {
    if (recorder?.state === 'recording') recorder.stop();
    exportStream?.getTracks().forEach(track => track.stop());
    for (const source of sources) { try { source.stop(); } catch {} }
    for (const item of Object.values(renderMedia)) if (item?.video) item.video.pause();
    audioContext.close();
  }
}

export async function exportVideo(plan, media, onProgress, signal, audio = {}) {
  const [W, H] = SHAPES[plan.shape];
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const frames = Math.round(total(plan) * FPS);
  await loadFonts();

  if (audio.voice || audio.music || Object.values(media).some(item => item?.video)) return exportVideoWithAudio(plan, media, canvas, ctx, onProgress, signal, audio);

  let config = null;
  if ('VideoEncoder' in window) {
    for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) {
      const c = { codec, width: W, height: H, bitrate: 6_000_000, framerate: FPS };
      try { if ((await VideoEncoder.isConfigSupported(c)).supported) { config = c; break; } } catch { /* try the next one */ }
    }
  }
  if (config) {
    const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width: W, height: H }, fastStart: 'in-memory' });
    let failed = null;
    const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: e => { failed = e; } });
    enc.configure(config);
    for (let f = 0; f < frames; f++) {
      if (signal?.aborted) { enc.close(); throw new DOMException('Stopped', 'AbortError'); }
      if (failed) throw failed;
      await syncExportVideo(plan, media, f / FPS);
      drawFrame(ctx, plan, media, f / FPS);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((f * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      enc.encode(frame, { keyFrame: f % (FPS * 2) === 0 });
      frame.close();
      if (enc.encodeQueueSize > 6 || f % 10 === 0) await new Promise(r => setTimeout(r, 0));
      onProgress?.((f + 1) / frames);
    }
    await enc.flush(); enc.close();
    if (failed) throw failed;
    muxer.finalize();
    return { blob: new Blob([muxer.target.buffer], { type: 'video/mp4' }), ext: 'mp4' };
  }

  // Older browsers: record the canvas as it plays, in real time.
  if (!canvas.captureStream || !('MediaRecorder' in window)) throw new Error('This browser cannot export video. Try a current Chrome, Edge, Safari or Firefox.');
  const stream = canvas.captureStream(FPS);
  const rec = new MediaRecorder(stream, { videoBitsPerSecond: 6_000_000 });
  const parts = []; rec.ondataavailable = e => e.data.size && parts.push(e.data);
  const done = new Promise(r => { rec.onstop = r; });
  rec.start();
  const t0 = performance.now(), dur = total(plan);
  await new Promise((resolve, reject) => {
    const tick = async () => {
      if (signal?.aborted) { rec.stop(); reject(new DOMException('Stopped', 'AbortError')); return; }
      const t = (performance.now() - t0) / 1000;
      await syncExportVideo(plan, media, Math.min(t, dur - 1 / FPS));
      drawFrame(ctx, plan, media, Math.min(t, dur - 1 / FPS));
      onProgress?.(Math.min(1, t / dur));
      if (t >= dur) resolve(); else requestAnimationFrame(tick);
    };
    tick();
  });
  rec.stop(); await done;
  return { blob: new Blob(parts, { type: rec.mimeType || 'video/webm' }), ext: (rec.mimeType || '').includes('mp4') ? 'mp4' : 'webm' };
}

export function coverJpeg(plan, media) {
  const [W, H] = SHAPES[plan.shape];
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const first = plan.scenes[0];
  drawFrame(canvas.getContext('2d'), plan, media, Math.min(first.dur * 0.6, first.dur - 0.05));
  return new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.9));
}
