// Checks the time arithmetic behind trims, speeds, cuts and captions. No browser needed.
import assert from 'node:assert/strict';
import test from 'node:test';
import { cut, firstTrim, fitTrim, headOf, heldFor, lines, spread, stretch, total, wordPos } from '../src/maker/timeline.js';

const clip = d => ({ type: 'video', duration: d });
const s = (o = {}) => ({ id: 1, text: '', dur: 2, in: 0, speed: 1, ...o });

test('a new clip opens on its middle', () => {
  assert.deepEqual(firstTrim(clip(10)), { in: 3.75, dur: 2.5, speed: 1 });
  assert.deepEqual(firstTrim(clip(1.2)), { in: 0, dur: 1.2, speed: 1 });
});
test('a trim never runs past the end of its clip, at any speed', () => {
  for (const speed of [0.5, 1, 2, 4]) for (const start of [-3, 0, 4, 9.9, 50]) for (const dur of [0, 1, 5, 99]) {
    const t = fitTrim({ in: start, dur, speed }, clip(10));
    assert.ok(t.in >= 0 && t.dur >= 0.19 && t.in + t.dur * t.speed <= 10.02, JSON.stringify({ speed, start, dur, t }));
  }
});
test('a longer scene uses more footage, then an earlier start, then slows, then holds', () => {
  assert.deepEqual(stretch(s({ in: 2 }), clip(10), 6), { dur: 6, in: 2, speed: 1 });
  assert.deepEqual(stretch(s({ in: 8 }), clip(10), 6), { dur: 6, in: 4, speed: 1 });
  const slow = stretch(s({ in: 1 }), clip(4), 6); assert.equal(slow.in, 0); assert.ok(Math.abs(slow.speed - 0.667) < 0.001); assert.ok(heldFor(slow, clip(4)) < 0.02);
  assert.equal(heldFor(stretch(s(), clip(2), 10), clip(2)), 6);
});
test('cutting a scene keeps its length, its footage and its line', () => {
  const [a, b] = cut(s({ in: 3, dur: 4, speed: 2, text: 'Stir it in' }), 1.5, 9);
  assert.equal(a.dur + b.dur, 4); assert.equal(b.in, 6); assert.equal(b.join, true);
  assert.equal(lines({ scenes: [a, b] }).length, 1); assert.equal(lines({ scenes: [a, b] })[0].dur, 4);
});
test('28 clips spread over 10 lines, in order, with every clip used once', () => {
  const clips = Array.from({ length: 28 }, (_, i) => ({ media: 'm' + i, clip: clip(5 + (i % 4)) })), said = Array.from({ length: 10 }, (_, i) => s({ id: i, text: 'Line ' + i, dur: 3 }));
  const out = spread(said, clips, c => ({ id: 'n' + c.media, text: '', media: c.media }));
  assert.deepEqual(out.map(x => x.media), clips.map(c => c.media));
  assert.deepEqual(lines({ scenes: out }).map(l => l.text), said.map(x => x.text));
});
test('fewer clips than lines leaves words waiting, never drops one', () => {
  const said = Array.from({ length: 6 }, (_, i) => s({ id: i, text: 'L' + i })), out = spread(said, [1, 2].map(i => ({ media: 'm' + i, clip: clip(5) })), c => ({ id: c.media, text: '', media: c.media }));
  assert.deepEqual(out.map(x => x.text), said.map(x => x.text)); assert.equal(out.filter(x => x.media).length, 2);
});
test('sharing clips again keeps the moment and speed already picked', () => {
  const [x] = spread([s({ text: 'Hi', dur: 2 })], [{ media: 'a', clip: clip(20), in: 11, speed: 2 }], c => ({ id: 'a', media: c.media, text: '' }));
  assert.equal(x.in, 11); assert.equal(x.speed, 2);
});
test('captions follow word times when there are any', () => {
  const line = { text: 'one two three', dur: 6, times: [1, 2, 4, 5] };
  assert.equal(wordPos(line, 0.5), -1); assert.equal(wordPos(line, 3), 1.5); assert.equal(wordPos(line, 5.5), 3);
  assert.equal(headOf({ scenes: [s(), s({ text: 'Go' })] }), 2); assert.equal(total({ scenes: [s(), s()] }), 4);
});
