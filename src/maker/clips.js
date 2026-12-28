// Reads raw video clips on the visitor's device: length, size, a still, a filmstrip,
// and exact frames for the export. Loaded only when someone adds a clip or makes a video.
import { ALL_FORMATS, AudioBufferSink, BlobSource, CanvasSink, Input } from 'mediabunny';

const open = file => new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
const still = canvas => new Promise((ok, no) => canvas.toBlob(async b => { try { const img = new Image(); img.src = URL.createObjectURL(b); await img.decode(); ok(img); } catch (e) { no(e); } }, 'image/jpeg', 0.8));

// A plain <video>, for the few files the fast reader cannot open.
async function element(url) {
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
  await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('This browser cannot open that video. iPhone clips open best in Safari, or in Chrome on a Mac.')); });
  return v;
}
const seek = (v, t) => new Promise(ok => { const go = Math.max(0, Math.min(v.duration - 0.03, t)); if (Math.abs(v.currentTime - go) < 0.002 && v.readyState >= 2) return ok(); v.onseeked = () => ok(); v.currentTime = go; });

async function track(file) {
  try { const input = open(file), v = await input.getPrimaryVideoTrack(); return v && (await v.canDecode()) ? { input, v } : null; } catch { return null; }
}

export async function readClip(file) {
  const src = URL.createObjectURL(file), base = { type: 'video', file, name: file.name, src };
  const got = await track(file);
  if (got) {
    const duration = await got.input.computeDuration([got.v]), k = 480 / Math.max(got.v.displayWidth, got.v.displayHeight);
    const sink = new CanvasSink(got.v, { width: Math.round(got.v.displayWidth * k), poolSize: 0 });
    const at = await sink.getCanvas(duration / 2) || await sink.getCanvas(await got.v.getFirstTimestamp());
    const out = { ...base, duration, w: got.v.displayWidth, h: got.v.displayHeight, poster: await still(at.canvas), sound: !!(await got.input.getPrimaryAudioTrack()) };
    got.input.dispose(); return out;
  }
  const v = await element(src); await seek(v, v.duration / 2);
  const c = document.createElement('canvas'), k = 480 / Math.max(v.videoWidth, v.videoHeight); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
  c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
  const out = { ...base, duration: v.duration, w: v.videoWidth, h: v.videoHeight, poster: await still(c), sound: true };
  v.removeAttribute('src'); v.load(); return out;
}

// Small stills across the whole clip, for the trim bar.
export async function filmstrip(clip, n = 10) {
  const times = Array.from({ length: n }, (_, i) => ((i + 0.5) / n) * clip.duration), out = [];
  const got = await track(clip.file), h = 72;
  if (got) { for await (const f of new CanvasSink(got.v, { height: h, poolSize: 0 }).canvasesAtTimestamps(times)) out.push((f?.canvas || document.createElement('canvas')).toDataURL('image/jpeg', 0.6)); got.input.dispose(); return out; }
  const v = await element(clip.src), c = document.createElement('canvas'); c.height = h; c.width = Math.round((h * v.videoWidth) / v.videoHeight);
  for (const t of times) { await seek(v, t); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); out.push(c.toDataURL('image/jpeg', 0.6)); }
  return out;
}

// Yields one picture for each asked time, in order, scaled to cover W by H.
export async function* framesAt(clip, times, W, H) {
  const got = await track(clip.file);
  if (got) {
    const first = await got.v.getFirstTimestamp(), wide = clip.w / clip.h > W / H, cover = wide ? { height: Math.min(H, clip.h) } : { width: Math.min(W, clip.w) };
    let last = null;
    for await (const f of new CanvasSink(got.v, { ...cover, poolSize: 3 }).canvasesAtTimestamps(times.map(t => Math.max(first, Math.min(clip.duration - 0.001, t))))) { last = f?.canvas || last; yield last; }
    got.input.dispose(); return;
  }
  const v = await element(clip.src);
  for (const t of times) { await seek(v, t); yield v; }
}

// The clip's own sound between two points, as [{ buffer, at }]. Null when it cannot be read.
export async function soundOf(clip, from, to) {
  try {
    const a = await open(clip.file).getPrimaryAudioTrack(); if (!a) return []; if (!(await a.canDecode())) return null;
    const out = []; for await (const b of new AudioBufferSink(a).buffers(from, to)) out.push({ buffer: b.buffer, at: b.timestamp }); return out;
  } catch { return null; }
}

// Phones name clips in the order they were filmed, so IMG_9 comes before IMG_10.
export const inOrder = files => [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
