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

// Cut one scene in two at `lt` seconds. The second part carries on the same line.
export function cut(s, lt, id) {
  if (s.dur < 0.4) return [s];
  const a = clamp(lt, 0.2, s.dur - 0.2);
  return [{ ...s, dur: r2(a), fadeOut: 0 }, { ...s, id, text: '', title: '', join: true, times: undefined, via: null, fadeIn: 0, in: r2(clipTime(s, a)), dur: r2(s.dur - a) }];
}

// --- joins ---
// How long the change from the scene before into scene k lasts. It sits half on each side of the
// cut, so choosing one never changes the length of the video or moves the voice.
export function joinSecs(plan, k) {
  const s = plan.scenes[k], b = plan.scenes[k - 1];
  return s?.via && b ? Math.min(s.viaSecs || 0.4, b.dur, s.dur) : 0;
}
// The change happening at time t, if any: { to, p } where p runs from 0 to 1.
export function joinAt(plan, t) {
  let c = 0;
  for (let k = 1; k < plan.scenes.length; k++) {
    c += plan.scenes[k - 1].dur; const d = joinSecs(plan, k);
    if (d && t > c - d / 2 && t < c + d / 2) return { to: k, p: (t - c + d / 2) / d, at: c };
    if (c - 5 > t) break;
  }
  return null;
}

// --- editing the list ---
// Taking out the first clip of a line hands its words to the next clip, so the line lives on.
export function removeScene(scenes, id) {
  const i = scenes.findIndex(s => s.id === id), s = scenes[i], next = scenes[i + 1];
  if (scenes.length < 2 || !s) return scenes;
  return scenes.flatMap((x, k) => (k === i ? [] : k === i + 1 && next.join && !(s.join && i > 0) ? [{ ...x, text: s.text, title: s.title, join: false, times: undefined }] : [x])).map((x, k) => (k ? x : { ...x, join: false, via: null }));
}
// Moves a clip. When a line runs over several clips the words keep their place and only the
// pictures swap; a clip that is a line of its own takes its words along.
export function moveScene(scenes, from, to) {
  if (from === to || !scenes[from] || !scenes[to]) return scenes;
  const shared = k => scenes[k].join || scenes[k + 1]?.join, slots = scenes.some((_, k) => k >= Math.min(from, to) && k <= Math.max(from, to) && shared(k));
  const out = [...scenes], [x] = out.splice(from, 1); out.splice(to, 0, x);
  return out.map((s, k) => ({ ...s, ...(slots ? { text: scenes[k].text, title: scenes[k].title, join: scenes[k].join, times: undefined } : {}), via: k ? scenes[k].via : null, viaSecs: scenes[k].viaSecs }));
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

// Loudness at `lt` seconds into something `dur` long that fades in and out.
export const fadeAt = (lt, dur, fadeIn = 0, fadeOut = 0) => clamp(Math.min(fadeIn ? lt / fadeIn : 1, fadeOut ? (dur - lt) / fadeOut : 1), 0, 1);

// Puts new words on an existing cut. The same number of lines keeps every trim and picture.
// Otherwise clips are shared out over the new lines, keeping the moments already picked.
export function reword(plan, media, fresh) {
  const old = lines(plan).filter(l => l.text.trim()), said = fresh.filter(s => s.text.trim());
  if (old.length && old.length === said.length) {
    const words = new Map(old.map((l, k) => [l.first, said[k]]));
    return plan.scenes.map((s, i) => { const n = words.get(i); return !n ? s : n.text === s.text && n.title === s.title ? s : { ...s, text: n.text, title: n.title, times: undefined, dur: isClip(media[s.media]) ? s.dur : Math.max(s.dur, n.dur) }; });
  }
  const kept = plan.scenes.filter(s => isClip(media[s.media]));
  return kept.length ? spread(fresh, kept.map(s => ({ ...s, clip: media[s.media] })), ({ clip, ...s }) => ({ ...s, text: '', title: '', times: undefined })).slice(0, MAX_SCENES) : fresh;
}
