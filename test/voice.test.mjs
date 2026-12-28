// Speaks made-up lines as bursts of sound with known timings, then checks each one is found.
import assert from 'node:assert/strict';
import test from 'node:test';
import { linesFromTaps, listen, matchLines, retime, weight } from '../src/maker/voice.js';
import { lines, total, words } from '../src/maker/timeline.js';

const RATE = 16000;
const TEXTS = ['Chole bhature, the way my mother makes it.', 'Soak the chickpeas overnight.', 'Now the masala. Onion, tomato, ginger and garlic.', 'Let it simmer for forty minutes.', 'Fry the bhature until they puff.', 'Serve it hot.'];
// each word is a burst as long as its weight; commas and full stops leave a short gap, lines a longer one
function speak(texts, noise = 0) {
  const out = [], at = []; let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const quiet = s => { for (let i = 0; i < s * RATE; i++) out.push(rnd() * noise); };
  quiet(0.6);
  for (const t of texts) {
    const start = out.length / RATE;
    for (const w of words(t)) { const n = weight(w) * 0.16 * RATE; for (let i = 0; i < n; i++) out.push(0.4 * Math.sin(i * 0.2) + rnd() * noise); quiet(/[.,]$/.test(w) && w !== words(t).at(-1) ? 0.25 : 0.03); }
    at.push([start, out.length / RATE]); quiet(0.55);
  }
  return { samples: Float32Array.from(out), at };
}

for (const [name, noise] of [['a clean recording', 0.0005], ['a noisy kitchen', 0.04]]) test(`finds every line in ${name}`, () => {
  const { samples, at } = speak(TEXTS, noise), found = matchLines(TEXTS, listen(samples, RATE));
  found.forEach((l, k) => assert.ok(Math.abs(l.start - at[k][0]) < 0.2, `line ${k + 1}: ${l.start} should be ${at[k][0]}`));
});
test('silence gives no match rather than a wrong one', () => assert.equal(matchLines(['Hello there', 'Bye'], { talk: [], dur: 3 }), null));
test('cuts land on the voice, and the video covers all of it', () => {
  const { samples, at } = speak(TEXTS, 0.001), heard = listen(samples, RATE), clip = { type: 'video', duration: 12 };
  const scenes = TEXTS.flatMap((t, k) => [0, 1].map(j => ({ id: k * 2 + j, text: j ? '' : t, join: !!j, dur: 1.5, in: 2, speed: 1, media: 'c' })));
  scenes.unshift({ id: 'intro', text: '', dur: 1.2, media: 'c', in: 0, speed: 1 });
  const { scenes: next, delay } = retime({ scenes }, { c: clip }, matchLines(TEXTS, heard), heard.dur), L = lines({ scenes: next }).slice(1);
  assert.equal(delay, 1.2);
  L.forEach((l, k) => assert.ok(Math.abs(l.start + l.times[0] - delay - at[k][0]) < 0.2, `line ${k + 1}`));
  assert.ok(total({ scenes: next }) >= heard.dur + delay);
});
test('taps put each line where it was tapped', () => {
  const { samples, at } = speak(TEXTS, 0.001);
  linesFromTaps(TEXTS, at.map(a => a[0]), listen(samples, RATE)).forEach((l, k) => { assert.equal(l.start, at[k][0]); assert.ok(l.end <= at[k][1] + 0.2); });
});
