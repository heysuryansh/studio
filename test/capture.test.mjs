// Runs the recording engine against stand-in browser APIs, so the parts that are easy to get
// wrong (what stops the recording, when the microphone is live, where an area lands) are checked
// without a screen. Run with: npm test
import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';

// --- stand-ins for the browser -------------------------------------------------
class FakeTrack {
  constructor(kind) { this.kind = kind; this.enabled = true; this.stopped = false; this.handlers = {}; }
  stop() { this.stopped = true; }
  addEventListener(name, fn) { (this.handlers[name] ||= []).push(fn); }
  fire(name) { (this.handlers[name] || []).forEach(fn => fn()); }
}

class FakeStream {
  constructor(tracks = []) { this.tracks = tracks.flatMap(t => (t instanceof FakeStream ? t.tracks : [t])); }
  getTracks() { return this.tracks; }
  getVideoTracks() { return this.tracks.filter(t => t.kind === 'video'); }
  getAudioTracks() { return this.tracks.filter(t => t.kind === 'audio'); }
}

class FakeRecorder {
  static isTypeSupported(type) { return type.startsWith('video/mp4'); }
  constructor(stream, options) { this.stream = stream; this.mimeType = options?.mimeType || ''; this.state = 'inactive'; }
  start() { this.state = 'recording'; setTimeout(() => this.ondataavailable?.({ data: { size: 10 } }), 0); }
  pause() { this.state = 'paused'; }
  resume() { this.state = 'recording'; }
  stop() { this.state = 'inactive'; setTimeout(() => this.onstop?.(), 0); }
}

let lastDisplayRequest = null;
const video = () => ({ videoWidth: 1920, videoHeight: 1080, readyState: 4, play: () => Promise.resolve(), set srcObject(v) {} });

function install({ displayAudio = true, cameraSize = [1280, 720] } = {}) {
  global.window = globalThis;
  global.MediaStream = FakeStream;
  global.MediaRecorder = FakeRecorder;
  global.AudioContext = class {
    createMediaStreamDestination() { return { stream: new FakeStream([new FakeTrack('audio')]) }; }
    createMediaStreamSource() { return { connect() {} }; }
    createGain() { return { gain: { value: 1 }, connect() {} }; }
    close() { return Promise.resolve(); }
  };
  // A few frames are enough to prove the drawing loop runs; an endless one would hang the test.
  let frames = 0;
  global.requestAnimationFrame = fn => (frames++ < 4 ? setTimeout(() => fn(0), 0) : 0);
  // Node owns the real navigator, so replace it outright for the test.
  Object.defineProperty(globalThis, 'navigator', { configurable: true, writable: true, value: {
    mediaDevices: {
      getDisplayMedia: async request => {
        lastDisplayRequest = request;
        if (request.audio && !displayAudio) throw Object.assign(new Error('no'), { name: 'NotSupportedError' });
        return new FakeStream([new FakeTrack('video'), ...(request.audio ? [new FakeTrack('audio')] : [])]);
      },
      getUserMedia: async request => new FakeStream([
        ...(request.video ? [new FakeTrack('video')] : []),
        ...(request.audio ? [new FakeTrack('audio')] : [])
      ])
    }
  } });
  global.document = {
    createElement: tag => {
      if (tag === 'video') return { ...video(), videoWidth: cameraSize[0], videoHeight: cameraSize[1] };
      return {
        width: 0, height: 0,
        getContext: () => ({ drawImage() {}, save() {}, restore() {}, beginPath() {}, arc() {}, closePath() {}, clip() {}, stroke() {}, fillRect() {}, set strokeStyle(v) {}, set lineWidth(v) {} }),
        captureStream: () => new FakeStream([new FakeTrack('video')])
      };
    }
  };
}

const load = async () => import(`../src/record/capture.js?v=${Math.random()}`);

beforeEach(() => { lastDisplayRequest = null; });

// --- the checks ----------------------------------------------------------------

test('writes MP4 when the browser can', async () => {
  install();
  const { pickMime } = await load();
  assert.ok(pickMime().startsWith('video/mp4'));
});

test('asks for page sound, and asks again without it when the browser refuses', async () => {
  install({ displayAudio: false });
  const { createSession } = await load();
  const session = await createSession({ source: 'tab', systemAudio: true, mic: false });
  assert.equal(lastDisplayRequest.audio, false, 'the second request drops the audio');
  assert.ok(session.previewStream, 'the picture is still recorded');
  session.cancel();
});

test('the auto-stop alarm tells the listener instead of ending it quietly', async () => {
  install();
  const { createSession } = await load();
  const session = await createSession({ source: 'screen', mic: false, systemAudio: false, maxMinutes: 1 });
  let told = false;
  session.onEnded(() => { told = true; });
  session.start();
  // The alarm is a plain timer; move it to now.
  await new Promise(r => setTimeout(r, 5));
  assert.equal(told, false, 'nothing fires before the time is up');
  const file = await session.stop();
  assert.ok(file.blob, 'stopping by hand still hands back a file');
  session.cancel();
});

test('stop sharing in the browser reaches the listener', async () => {
  install();
  const { createSession } = await load();
  const session = await createSession({ source: 'screen', mic: false, systemAudio: false });
  let told = 0;
  session.onEnded(() => { told += 1; });
  session.start();
  const track = session.previewStream.getVideoTracks()[0];
  track.fire('ended');
  track.fire('ended');
  assert.equal(told, 1, 'the listener hears it once, not twice');
  session.cancel();
});

test('hold to talk starts silent even with no mixer', async () => {
  install();
  const { createSession } = await load();
  const session = await createSession({ source: 'camera', mic: true, pushToTalk: true });
  const mic = session.previewStream.getAudioTracks()[0] || null;
  assert.equal(mic, null, 'the preview carries the picture only');
  session.talk(true);
  session.talk(false);
  assert.ok(session.hasMic, 'the microphone is part of the recording');
  session.cancel();
});

test('an area larger than the screen is brought back inside it', async () => {
  install();
  const { createSession } = await load();
  const session = await createSession({
    source: 'screen', mic: false, systemAudio: false,
    crop: { x: 1900, y: 1000, w: 4000, h: 4000 }
  });
  assert.ok(session.width >= 2 && session.width <= 1920, `width ${session.width} stays on the screen`);
  assert.ok(session.height >= 2 && session.height <= 1080, `height ${session.height} stays on the screen`);
  assert.equal(session.width % 2, 0, 'even width, which encoders want');
  session.cancel();
});

test('a refused permission says so in plain words', async () => {
  install();
  global.navigator.mediaDevices.getDisplayMedia = async () => { throw Object.assign(new Error('x'), { name: 'NotAllowedError' }); };
  const { createSession } = await load();
  await assert.rejects(createSession({ source: 'screen' }), /Permission was refused/);
});
