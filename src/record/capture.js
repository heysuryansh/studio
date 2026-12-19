// Records the screen, a window, a tab or the camera, all in the visitor's browser.
// Nothing is uploaded. Written from the browser's own capture APIs.

export const SOURCES = {
  screen: { label: 'Whole screen', surface: 'monitor' },
  window: { label: 'One window', surface: 'window' },
  tab: { label: 'One tab', surface: 'browser' },
  camera: { label: 'Camera only', surface: null }
};

export const BUBBLE_CORNERS = ['Bottom left', 'Bottom right', 'Top left', 'Top right'];

// Best container this browser can actually write. MP4 first so the file drops straight into any editor.
const MIME_TYPES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm'
];

export function pickMime() {
  if (!('MediaRecorder' in window)) return null;
  return MIME_TYPES.find(t => MediaRecorder.isTypeSupported(t)) || '';
}

export function supported() {
  return !!(navigator.mediaDevices?.getDisplayMedia && 'MediaRecorder' in window);
}

const stopAll = stream => stream?.getTracks().forEach(t => t.stop());

async function getDisplay(source, wantSystemAudio) {
  const video = { frameRate: { ideal: 30, max: 60 } };
  if (SOURCES[source]?.surface) video.displaySurface = SOURCES[source].surface;
  // Chrome and Edge only offer page sound when the visitor shares a tab and ticks the audio box.
  // Safari refuses the whole request if audio is asked for, so fall back to the picture alone.
  if (wantSystemAudio) {
    try {
      return await navigator.mediaDevices.getDisplayMedia({
        video,
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      });
    } catch (err) {
      if (err?.name === 'NotAllowedError') throw err; // the visitor said no, do not ask twice
    }
  }
  return navigator.mediaDevices.getDisplayMedia({ video, audio: false });
}

// Opens the picker on its own, so an area can be chosen on a still preview before recording.
export const prepareDisplay = (source, wantSystemAudio) => getDisplay(source, wantSystemAudio);

// Draws the shared picture, and the camera circle on top of it, frame by frame.
function compose({ displayVideo, cameraVideo, crop, bubble, width, height }) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  let live = true;

  const draw = () => {
    if (!live) return;
    if (displayVideo && displayVideo.readyState >= 2) {
      const sx = crop ? crop.x : 0, sy = crop ? crop.y : 0;
      const sw = crop ? crop.w : displayVideo.videoWidth, sh = crop ? crop.h : displayVideo.videoHeight;
      ctx.drawImage(displayVideo, sx, sy, sw, sh, 0, 0, width, height);
    } else if (!displayVideo && cameraVideo && cameraVideo.readyState >= 2) {
      const k = Math.max(width / cameraVideo.videoWidth, height / cameraVideo.videoHeight);
      const w = cameraVideo.videoWidth * k, h = cameraVideo.videoHeight * k;
      ctx.drawImage(cameraVideo, (width - w) / 2, (height - h) / 2, w, h);
    }
    if (displayVideo && cameraVideo && bubble && cameraVideo.readyState >= 2) {
      const d = Math.round(Math.min(width, height) * bubble.size);
      const pad = Math.round(d * 0.18);
      const right = bubble.corner.includes('right'), top = bubble.corner.includes('top');
      const x = right ? width - d - pad : pad;
      const y = top ? pad : height - d - pad;
      const side = Math.min(cameraVideo.videoWidth, cameraVideo.videoHeight);
      ctx.save();
      ctx.beginPath();
      ctx.arc(x + d / 2, y + d / 2, d / 2, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(
        cameraVideo,
        (cameraVideo.videoWidth - side) / 2, (cameraVideo.videoHeight - side) / 2, side, side,
        x, y, d, d
      );
      ctx.restore();
      ctx.beginPath();
      ctx.arc(x + d / 2, y + d / 2, d / 2, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = Math.max(2, d * 0.02);
      ctx.stroke();
    }
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
  return { canvas, stop: () => { live = false; } };
}

const playing = stream => {
  const video = document.createElement('video');
  video.srcObject = stream; video.muted = true; video.playsInline = true;
  const ready = video.play().catch(() => {});
  return { video, ready };
};

/**
 * Opens the pickers, builds one stream and hands back a session you can start, pause and stop.
 * options: { source, camera, bubble, mic, systemAudio, pushToTalk, crop, maxMinutes }
 */
export async function createSession(options = {}) {
  const { source = 'screen', camera = false, bubble = null, mic = false, systemAudio = false, pushToTalk = false, crop = null, maxMinutes = 0 } = options;
  // The picker may already have run, so an area could be chosen before recording starts.
  let given = options.displayStream || null;
  const mime = pickMime();
  if (mime === null) throw new Error('This browser cannot record video. Try a current Chrome, Edge or Safari.');

  let displayStream = null, cameraStream = null, micStream = null, composed = null, audioContext = null;
  const cleanup = () => {
    composed?.stop();
    stopAll(displayStream); stopAll(cameraStream); stopAll(micStream);
    audioContext?.close().catch(() => {});
  };

  try {
    if (source !== 'camera') displayStream = given || await getDisplay(source, systemAudio);
    if (camera || source === 'camera') {
      cameraStream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }
      });
    }
    if (mic) {
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
    }

    const displayPlay = displayStream ? playing(displayStream) : null;
    const cameraPlay = cameraStream ? playing(cameraStream) : null;
    await Promise.all([displayPlay?.ready, cameraPlay?.ready].filter(Boolean));
    // Give the first frame a moment, so width and height are real numbers.
    await new Promise(r => setTimeout(r, 120));

    const displayVideo = displayPlay?.video || null;
    const cameraVideo = cameraPlay?.video || null;
    const needsCanvas = !!(crop || (displayVideo && cameraVideo && bubble));

    let videoTrack, width, height;
    if (source === 'camera') {
      width = cameraVideo.videoWidth || 1280; height = cameraVideo.videoHeight || 720;
      videoTrack = cameraStream.getVideoTracks()[0];
    } else if (needsCanvas) {
      // Keep the chosen area inside the picture, and on even pixels, which encoders prefer.
      const safe = crop ? {
        x: Math.max(0, Math.min(crop.x, displayVideo.videoWidth - 2)),
        y: Math.max(0, Math.min(crop.y, displayVideo.videoHeight - 2)),
        w: crop.w, h: crop.h
      } : null;
      if (safe) {
        safe.w = Math.max(2, Math.min(crop.w, displayVideo.videoWidth - safe.x));
        safe.h = Math.max(2, Math.min(crop.h, displayVideo.videoHeight - safe.y));
      }
      width = Math.round((safe ? safe.w : displayVideo.videoWidth) / 2) * 2;
      height = Math.round((safe ? safe.h : displayVideo.videoHeight) / 2) * 2;
      composed = compose({ displayVideo, cameraVideo, crop: safe, bubble, width, height });
      videoTrack = composed.canvas.captureStream(30).getVideoTracks()[0];
    } else {
      width = displayVideo.videoWidth; height = displayVideo.videoHeight;
      videoTrack = displayStream.getVideoTracks()[0];
    }

    // One audio track, mixed, so the file plays everywhere.
    const audioTracks = [];
    const systemTrack = displayStream?.getAudioTracks()[0] || null;
    const micTrack = micStream?.getAudioTracks()[0] || null;
    let micGain = null;
    if (systemTrack && micTrack) {
      audioContext = new AudioContext();
      const mixed = audioContext.createMediaStreamDestination();
      audioContext.createMediaStreamSource(new MediaStream([systemTrack])).connect(mixed);
      micGain = audioContext.createGain();
      micGain.gain.value = pushToTalk ? 0 : 1;
      audioContext.createMediaStreamSource(new MediaStream([micTrack])).connect(micGain);
      micGain.connect(mixed);
      audioTracks.push(mixed.stream.getAudioTracks()[0]);
    } else if (micTrack || systemTrack) {
      audioTracks.push(micTrack || systemTrack);
    }

    const stream = new MediaStream([videoTrack, ...audioTracks]);
    const recorder = new MediaRecorder(stream, {
      ...(mime ? { mimeType: mime } : {}),
      videoBitsPerSecond: 8_000_000,
      audioBitsPerSecond: 160_000
    });
    const parts = [];
    recorder.ondataavailable = e => { if (e.data.size) parts.push(e.data); };

    // Push to talk with no mixer: the microphone track itself starts silent.
    if (pushToTalk && !micGain && micTrack) micTrack.enabled = false;

    let alarm = null;
    const listeners = [];
    const ended = () => listeners.splice(0).forEach(fn => fn());

    const session = {
      width, height,
      mimeType: recorder.mimeType || mime || 'video/webm',
      ext: (recorder.mimeType || mime || '').includes('mp4') ? 'mp4' : 'webm',
      hasMic: !!micTrack,
      previewStream: new MediaStream([videoTrack]),

      // Push to talk: the mic is silent until the key is held.
      talk(on) {
        if (micGain) micGain.gain.value = on ? 1 : 0;
        else if (micTrack) micTrack.enabled = on;
      },
      muteMic(muted) {
        if (micTrack) micTrack.enabled = !muted;
      },

      start() {
        recorder.start(1000);
        // The alarm tells whoever is listening; it never ends the recording behind their back,
        // or the file would be finished with nobody holding it.
        if (maxMinutes > 0) alarm = setTimeout(ended, maxMinutes * 60_000);
      },
      pause() { if (recorder.state === 'recording') recorder.pause(); },
      resume() { if (recorder.state === 'paused') recorder.resume(); },

      // Resolves with the finished file.
      stop() {
        clearTimeout(alarm);
        return new Promise(resolve => {
          const finish = () => {
            cleanup();
            resolve({ blob: new Blob(parts, { type: session.mimeType }), ext: session.ext, width, height });
          };
          if (recorder.state === 'inactive') finish();
          else { recorder.onstop = finish; recorder.stop(); }
        });
      },
      cancel() { clearTimeout(alarm); listeners.length = 0; try { recorder.stop(); } catch { /* already stopped */ } cleanup(); },

      // Fires once when the recording should wrap up on its own: the browser's "Stop sharing"
      // button, or the auto-stop alarm. Whoever listens is expected to call stop().
      onEnded(fn) {
        listeners.push(fn);
        videoTrack.addEventListener('ended', ended);
        displayStream?.getVideoTracks()[0]?.addEventListener('ended', ended);
      }
    };
    return session;
  } catch (err) {
    cleanup();
    if (err?.name === 'NotAllowedError') throw new Error('Permission was refused, so there is nothing to record.');
    throw err;
  }
}

export const fileName = ext => {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return `studio-recording-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.${ext}`;
};

export const clock = seconds => {
  const s = Math.max(0, Math.round(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
