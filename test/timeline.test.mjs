// Checks the time arithmetic behind trims, speeds, cuts and captions. No browser needed.
import assert from 'node:assert/strict';
import test from 'node:test';
import { cut, fadeAt, firstTrim, fitTrim, headOf, heldFor, joinAt, joinSecs, lines, moveScene, removeScene, reword, spread, stretch, total, wordPos } from '../src/maker/timeline.js';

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

const list = (...x) => x.map(([id, text, more]) => s({ id, text, join: !text, ...more }));
test('a transition sits across the cut, half on each side, and is never longer than its clips', () => {
  const plan = { scenes: [s({ id: 1, dur: 2 }), s({ id: 2, dur: 0.6, via: 'Zoom', viaSecs: 1 }), s({ id: 3, dur: 3, via: 'Fade', viaSecs: 0.5 })] };
  assert.equal(joinSecs(plan, 0), 0); assert.equal(joinSecs(plan, 1), 0.6);
  assert.equal(joinAt(plan, 1.6), null); assert.equal(joinAt(plan, 2).to, 1); assert.ok(Math.abs(joinAt(plan, 2).p - 0.5) < 1e-9);
  // at every moment at most one is playing, and the length is just the scenes
  for (let t = 0; t < total(plan); t += 0.01) { const j = joinAt(plan, t); assert.ok(!j || (j.p > 0 && j.p < 1)); }
  assert.ok(Math.abs(total(plan) - 5.6) < 1e-9);
});
test('deleting the first clip of a line hands its words to the next clip', () => {
  const out = removeScene(list([1, 'Soak'], [2, ''], [3, 'Fry'], [4, '']), 1);
  assert.deepEqual(out.map(x => [x.id, x.text, x.join]), [[2, 'Soak', false], [3, 'Fry', false], [4, '', true]]);
  assert.deepEqual(removeScene(list([1, 'Soak'], [2, ''], [3, 'Fry']), 2).map(x => x.text), ['Soak', 'Fry']);
});
test('moving clips inside a shared line keeps the script in order', () => {
  const out = moveScene(list([1, 'Soak'], [2, ''], [3, 'Fry'], [4, '']), 3, 0);
  assert.deepEqual(out.map(x => x.id), [4, 1, 2, 3]); assert.deepEqual(lines({ scenes: out }).map(l => l.text), ['Soak', 'Fry']);
});
test('a clip with a caption of its own takes it along', () => assert.deepEqual(moveScene(list([1, 'A'], [2, 'B'], [3, 'C']), 2, 0).map(x => x.text), ['C', 'A', 'B']));
test('new words on the same number of lines keep every trim', () => {
  const plan = { scenes: list([1, 'Soak', { media: 'a', in: 4 }], [2, '', { media: 'b', in: 5 }], [3, 'Fry', { media: 'c', in: 6 }]) }, media = { a: clip(20), b: clip(20), c: clip(20) };
  const out = reword(plan, media, list([8, 'Soak overnight'], [9, 'Fry until gold']));
  assert.deepEqual(out.map(x => [x.id, x.text, x.in]), [[1, 'Soak overnight', 4], [2, '', 5], [3, 'Fry until gold', 6]]);
  assert.deepEqual(reword(plan, media, list([8, 'One line'])).map(x => [x.media, x.in]), [['a', 4], ['b', 5], ['c', 6]]);
});
test('sound fades in and out', () => { assert.equal(fadeAt(0.5, 10, 1, 2), 0.5); assert.equal(fadeAt(5, 10, 1, 2), 1); assert.equal(fadeAt(9, 10, 1, 2), 0.5); assert.equal(fadeAt(0, 10), 1); });
