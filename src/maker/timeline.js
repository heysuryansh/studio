// Time arithmetic for a reel. No drawing and no browser APIs, so it can be tested on its own.
export const MAX_SCENES = 60;
export const MAX_STILL = 30; // seconds one picture or words-only scene may last
export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];

export const words = text => text.trim().split(/\s+/).filter(Boolean);
export const total = plan => plan.scenes.reduce((a, s) => a + s.dur, 0);
export const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const r2 = n => Math.round(n * 100) / 100;

export function sceneAt(plan, t) {
  let start = 0;
  for (let i = 0; i < plan.scenes.length; i++) {
    const s = plan.scenes[i];
    if (t < start + s.dur || i === plan.scenes.length - 1) return { i, s, start, lt: Math.max(0, t - start) };
    start += s.dur;
  }
}

// A caption can run across several scenes: a scene marked `join` carries on the line before it.
// Returns [{ first, last, start, dur, text, times }], one per line.
export function lines(plan) {
  const out = []; let start = 0;
  plan.scenes.forEach((s, i) => {
    const open = out[out.length - 1];
    if (s.join && open) { open.last = i; open.dur += s.dur; } else out.push({ first: i, last: i, start, dur: s.dur, text: s.text, times: s.times });
    start += s.dur;
  });
  return out;
}
export const lineAt = (plan, i) => lines(plan).find(l => i >= l.first && i <= l.last);

// How far into a line we are, counted in words (2.5 = halfway through the third word).
// With times from the voice, the words follow it. Without, they are spread over the line.
export function wordPos(line, lt, tail = 0.35) {
  const n = words(line.text).length; if (!n) return 0;
  const T = line.times;
  if (T?.length === n + 1) {
    if (lt < T[0]) return -1;
    for (let k = 0; k < n; k++) if (lt < T[k + 1]) return k + (lt - T[k]) / Math.max(0.01, T[k + 1] - T[k]);
    return n;
  }
  return (lt / Math.max(0.5, line.dur - tail)) * n;
}
export function wordStart(line, k, tail = 0.35) {
  const n = words(line.text).length;
  return line.times?.length === n + 1 ? line.times[k] : (k / n) * Math.max(0.5, line.dur - tail);
}

// --- clips ---
export const isClip = item => item?.type === 'video';
export const clipTime = (s, lt) => (s.in || 0) + lt * (s.speed || 1);
// The longest this scene can run before its clip ends.
export const room = (s, clip) => r2((clip.duration - (s.in || 0)) / (s.speed || 1));

// A new clip starts from its middle, where the action usually is, and runs 2.5 seconds.
export function firstTrim(clip) {
  const dur = r2(Math.min(2.5, clip.duration));
  return { in: r2(Math.max(0, (clip.duration - dur) / 2)), dur, speed: 1 };
}

// Keep a trim inside its clip after any change to in, dur or speed.
export function fitTrim(s, clip) {
  const speed = s.speed || 1, start = clamp(s.in || 0, 0, Math.max(0, clip.duration - 0.2 * speed));
  return { in: r2(start), speed, dur: r2(clamp(s.dur, 0.2, Math.max(0.2, (clip.duration - start) / speed))) };
}

// Give a clip scene a new length. Uses more footage first, then an earlier start, then slows down.
// Past that the last frame is held, and the checks say so.
export function stretch(s, clip, dur) {
  if (!clip) return { dur: r2(dur) };
  let speed = s.speed || 1, start = s.in || 0;
  if (start + dur * speed > clip.duration) start = Math.max(0, clip.duration - dur * speed);
  if (dur * speed > clip.duration) speed = Math.max(0.5, clip.duration / dur);
  return { dur: r2(dur), in: r2(start), speed: Math.round(speed * 1000) / 1000 };
}
export const heldFor = (s, clip) => Math.max(0, r2(s.dur - (clip.duration - (s.in || 0)) / (s.speed || 1)));

// Cut one clip scene in two at `lt` seconds. The second part carries on the same line.
export function cut(s, lt, id) {
  const a = clamp(lt, 0.2, s.dur - 0.2); if (s.dur < 0.4) return [s];
  return [{ ...s, dur: r2(a) }, { ...s, id, text: '', title: '', join: true, times: undefined, in: r2(clipTime(s, a)), dur: r2(s.dur - a) }];
}

// Share clips out over the lines of a script, in order, so 28 clips and 10 lines just work.
export function spread(scenes, clips, make) {
  if (!scenes.length) return clips.map(c => make(c));
  const out = []; let used = 0;
  scenes.forEach((s, k) => {
    const upto = Math.round(((k + 1) * clips.length) / scenes.length), mine = clips.slice(used, Math.max(upto, 0)); used = Math.max(used, upto);
    if (!mine.length) { out.push(s); return; }
    // the clips of a line share its reading time, but never less than a second each
    const each = Math.max(1, s.dur / mine.length);
    mine.forEach((c, j) => {
      const m = make(c), speed = c.speed || 1, dur = Math.min(each, c.clip.duration / speed), latest = c.clip.duration - dur * speed;
      out.push({ ...m, ...(j ? {} : { id: s.id, text: s.text, title: s.title }), join: j > 0, dur: r2(dur), speed, in: r2(clamp(c.in ?? latest / 2, 0, Math.max(0, latest))) });
    });
  });
  return out;
}

// Seconds before the first line with words. A matched voice waits this long.
export const headOf = plan => { const l = lines(plan).find(x => x.text.trim()); return l ? l.start : 0; };
export const startOf = (plan, i) => plan.scenes.slice(0, i).reduce((a, s) => a + s.dur, 0);
