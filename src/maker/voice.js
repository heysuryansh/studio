// Finds where each line of the script is spoken, by listening for pauses.
// It does not recognise words, so it works in any language and never leaves the device.
import { lines, stretch, words } from './timeline.js';

const STEP = 0.02; // seconds per loudness reading

export async function decode(blob) {
  const ctx = new OfflineAudioContext(2, 1, 48000);
  try { return await ctx.decodeAudioData(await blob.arrayBuffer()); } catch { throw new Error('That sound file could not be read. Try an MP3, M4A or WAV.'); }
}

// The shape of a sound for drawing: 20 heights a second, the tallest being 1.
export function peaks(buffer) {
  const d = buffer.getChannelData(0), n = Math.floor(buffer.sampleRate / 20), out = [];
  for (let i = 0; i < d.length; i += n) { let m = 0; for (let k = i; k < Math.min(d.length, i + n); k += 8) if (Math.abs(d[k]) > m) m = Math.abs(d[k]); out.push(m); }
  const top = Math.max(0.01, ...out); return out.map(x => x / top);
}

// Loudness over time, and the stretches where someone is speaking.
export function listen(samples, rate) {
  const n = Math.max(1, Math.floor(rate * STEP)), db = [];
  for (let i = 0; i + n <= samples.length; i += n) { let e = 0; for (let k = i; k < i + n; k++) e += samples[k] * samples[k]; db.push(10 * Math.log10(e / n + 1e-9)); }
  const sorted = [...db].sort((a, b) => a - b), at = q => sorted[Math.floor(q * (sorted.length - 1))] ?? -90;
  const quiet = at(0.1), loud = at(0.95), gate = Math.max(quiet + (loud - quiet) * 0.3, loud - 34);
  const flat = loud - quiet < 6; // steady sound with no pauses: treat it all as speech
  let talk = [], open = null;
  db.forEach((v, i) => { const on = flat || v > gate; if (on && open === null) open = i; if (!on && open !== null) { talk.push([open * STEP, i * STEP]); open = null; } });
  if (open !== null) talk.push([open * STEP, db.length * STEP]);
  talk = talk.filter(([a, b]) => b - a >= 0.05).reduce((out, x) => { const p = out[out.length - 1]; if (p && x[0] - p[1] < 0.09) p[1] = x[1]; else out.push([...x]); return out; }, []);
  // speech starts softly, just before it is loud enough to notice
  talk = talk.map(([a, b], i) => [Math.max(i ? talk[i - 1][1] : 0, a - 0.08), b]);
  return { talk, dur: samples.length / rate };
}

// Rough speaking length of a word: vowel groups for Latin letters, characters for other scripts.
export function weight(word) {
  const w = word.toLowerCase().normalize('NFC');
  if (/[a-z]/.test(w)) return Math.max(1, (w.replace(/e\b/, '').match(/[aeiouyà-ÿ]+/g) || []).length) + 0.35;
  if (/\d/.test(w)) return (w.match(/\d/g).length) * 1.6;
  return Math.max(1, (w.match(/\p{L}/gu) || []).length * 0.85) + 0.35;
}
const spoken = (talk, a, b) => talk.reduce((sum, [x, y]) => sum + Math.max(0, Math.min(b, y) - Math.max(a, x)), 0);

// Places to end a line: every pause, plus points inside speech in case two lines run together.
function places(talk) {
  const out = [];
  talk.forEach(([a, b], i) => {
    for (let t = a + 0.3; t < b - 0.25; t += 0.15) out.push({ end: t, next: t, cost: 1.1 });
    if (talk[i + 1]) { const gap = talk[i + 1][0] - b; out.push({ end: b, next: talk[i + 1][0], cost: gap > 0.25 ? -0.8 * Math.min(1.6, gap) : 0.35 - gap }); }
  });
  return out;
}

// Chooses the set of pauses that best matches how long each line should take to say.
export function matchLines(texts, heard) {
  const { talk } = heard, K = texts.length; if (!talk.length || !K) return null;
  const first = talk[0][0], last = talk[talk.length - 1][1];
  const w = texts.map(t => words(t).reduce((a, x) => a + weight(x), 0) || 1), rate = spoken(talk, first, last) / w.reduce((a, b) => a + b, 0);
  const P = [{ end: first, next: first, cost: 0 }, ...places(talk), { end: last, next: last, cost: 0 }], N = P.length;
  if (N - 1 < K) return null;
  // running total of speech, so the length between two places is one subtraction
  const sum = P.map(p => spoken(talk, first, p.end));
  // long pauses up to each place. A line should hold about as many as its own punctuation asks for:
  // "Second. A clear winter night." has one inside it, "Give it a stir" has none.
  const gaps = P.map(p => talk.reduce((c, x, i) => c + (i && x[0] - talk[i - 1][1] > 0.3 && x[0] <= p.end + 1e-6 ? 1 : 0), 0));
  const stops = texts.map(t => ({ full: (t.trim().match(/[.!?।…]\s+\S/g) || []).length, soft: (t.trim().match(/[,;:—–-]\s+\S/g) || []).length }));
  let best = P.map((_, j) => (j ? Infinity : 0)); const from = [];
  for (let k = 0; k < K; k++) {
    const want = w[k] * rate, now = P.map(() => Infinity), back = P.map(() => 0);
    for (let j = k + 1; j < N; j++) {
      if ((k === K - 1) !== (j === N - 1)) continue;
      for (let i = k; i < j; i++) {
        if (best[i] === Infinity) continue;
        const got = sum[j] - sum[i]; if (got <= 0.05) continue;
        // the pause at i itself sits between lines, so it does not count as inside
        const inside = Math.max(0, gaps[j] - gaps[i] - (P[i].next - P[i].end > 0.3 ? 1 : 0));
        const odd = Math.max(0, stops[k].full - inside, inside - stops[k].full - stops[k].soft);
        const c = best[i] + 3 * Math.log(got / want) ** 2 + 0.7 * odd + P[j].cost;
        if (c < now[j]) { now[j] = c; back[j] = i; }
      }
    }
    best = now; from.push(back);
  }
  if (best[N - 1] === Infinity) return null;
  const out = []; let j = N - 1;
  for (let k = K - 1; k >= 0; k--) { const i = from[k][j]; out.unshift({ start: P[i].next, end: P[j].end }); j = i; }
  return out.map((l, k) => ({ ...l, words: wordTimes(texts[k], l.start, l.end, talk) }));
}

// From taps: each line runs from its tap to the last speech before the next one.
export function linesFromTaps(texts, taps, heard) {
  return texts.map((t, k) => {
    const start = taps[k], limit = taps[k + 1] ?? heard.dur;
    // speech that mostly falls after the next tap belongs to the next line
    const inside = heard.talk.filter(([a, b]) => b > start && a < limit && (Math.min(b, limit) - a) * 2 > b - a), end = inside.length ? Math.min(limit, inside[inside.length - 1][1]) : limit;
    return { start, end: Math.max(end, start + 0.2), words: wordTimes(t, start, Math.max(end, start + 0.2), heard.talk) };
  });
}

// Start time of each word (and the end of the last), moving only while there is speech.
export function wordTimes(text, a, b, talk) {
  const w = words(text).map(weight), all = w.reduce((x, y) => x + y, 0) || 1, voice = spoken(talk, a, b);
  const at = share => {
    if (voice < 0.1) return a + (b - a) * share;
    let left = voice * share;
    for (const [x, y] of talk) { const s = Math.max(a, x), e = Math.min(b, y); if (e <= s) continue; if (left <= e - s + 1e-6) return s + left; left -= e - s; }
    return b;
  };
  let seen = 0; const out = w.map(x => { const t = at(seen / all); seen += x; return t; });
  return [...out, b];
}

// Moves every cut so each line lands with the voice. Scenes before the first line play first,
// and the voice waits for them. Returns the new scenes and when the voice starts.
export function retime(plan, media, spokenLines, voiceDur) {
  const L = lines(plan), head = L.findIndex(l => l.text.trim()), scenes = plan.scenes.map(s => ({ ...s, times: undefined }));
  const delay = plan.scenes.slice(0, L[head].first).reduce((a, s) => a + s.dur, 0);
  // a line owns the scenes up to the next line that has words
  const own = L.map((l, k) => ({ ...l, k })).filter((l, k) => k >= head && l.text.trim());
  own.forEach((l, k) => {
    const lastScene = (own[k + 1] ? own[k + 1].first : scenes.length) - 1, v = spokenLines[k];
    const from = k ? Math.max(0, v.start - 0.08) : 0, to = own[k + 1] ? Math.max(from + 0.3, spokenLines[k + 1].start - 0.08) : Math.max(voiceDur, v.end) + 0.5;
    const span = to - from; let was = 0; for (let i = l.first; i <= lastScene; i++) was += scenes[i].dur;
    let left = span;
    for (let i = l.first; i <= lastScene; i++) {
      const s = scenes[i], dur = i === lastScene ? left : Math.max(0.2, (s.dur / was) * span), clip = media[s.media]?.type === 'video' ? media[s.media] : null;
      Object.assign(s, stretch(s, clip, Math.max(0.2, dur))); left -= s.dur;
    }
    scenes[l.first].times = v.words.map(t => Math.round((t - from) * 1000) / 1000);
  });
  return { scenes, delay };
}
