import { useCallback, useEffect, useRef, useState } from 'react';
import { BUBBLE_CORNERS, SOURCES, clock, createSession, fileName, prepareDisplay, supported } from './capture.js';
import { driveReady, saveToDrive } from './drive.js';
import './record.css';

const BUBBLE_SIZES = { Small: 0.14, Medium: 0.2, Large: 0.28 };
const STOP_AFTER = [0, 1, 5, 15, 30];

export default function Recorder() {
  const [stage, setStage] = useState('setup'); // setup, area, counting, recording, done
  const [source, setSource] = useState('screen');
  const [camera, setCamera] = useState(false);
  const [corner, setCorner] = useState('Bottom right');
  const [bubbleSize, setBubbleSize] = useState('Medium');
  const [mic, setMic] = useState(true);
  const [systemAudio, setSystemAudio] = useState(true);
  const [pushToTalk, setPushToTalk] = useState(false);
  const [pickArea, setPickArea] = useState(false);
  const [countdown, setCountdown] = useState(3);
  const [stopAfter, setStopAfter] = useState(0);

  const [count, setCount] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [paused, setPaused] = useState(false);
  const [micOff, setMicOff] = useState(false);
  const [talking, setTalking] = useState(false);
  const [result, setResult] = useState(null);
  const [drive, setDrive] = useState(null);
  const [error, setError] = useState('');

  const session = useRef(null);
  const pending = useRef(null); // display stream waiting for an area to be chosen
  const preview = useRef(null);
  const areaVideo = useRef(null);
  const [box, setBox] = useState(null);
  const drag = useRef(null);

  useEffect(() => { document.title = 'Studio: record your screen'; }, []);
  useEffect(() => () => { session.current?.cancel(); pending.current?.getTracks().forEach(t => t.stop()); }, []);

  // The preview element only exists once the recording screen has rendered.
  useEffect(() => {
    if (stage !== 'recording' || !preview.current || !session.current) return;
    preview.current.srcObject = session.current.previewStream;
    preview.current.play().catch(() => {});
  }, [stage]);

  useEffect(() => {
    if (stage !== 'recording' || paused) return;
    const id = setInterval(() => setSeconds(s => s + 1), 1000);
    return () => clearInterval(id);
  }, [stage, paused]);

  const finish = useCallback(async () => {
    const live = session.current;
    if (!live) return;
    session.current = null;
    const file = await live.stop();
    setResult({ ...file, url: URL.createObjectURL(file.blob), name: fileName(file.ext) });
    setStage('done');
  }, []);

  const begin = async (displayStream = null, crop = null) => {
    setError('');
    try {
      const live = await createSession({
        source, camera, mic, systemAudio: systemAudio && source !== 'camera', pushToTalk, crop, displayStream,
        bubble: camera && source !== 'camera' ? { corner: corner.toLowerCase(), size: BUBBLE_SIZES[bubbleSize] } : null,
        maxMinutes: stopAfter
      });
      session.current = live;
      // Stop sharing, or the auto-stop alarm, ends it the same way the Stop button does.
      live.onEnded(() => { if (session.current) finish(); });
      if (countdown > 0) {
        setStage('counting');
        for (let n = countdown; n > 0; n--) {
          setCount(n);
          await new Promise(r => setTimeout(r, 1000));
        }
      }
      if (!session.current) return; // cancelled while counting
      live.start();
      setSeconds(0); setPaused(false); setMicOff(false);
      setStage('recording');
    } catch (err) {
      // Let go of the shared screen, or the browser keeps saying it is being shared.
      session.current?.cancel();
      session.current = null;
      displayStream?.getTracks().forEach(t => t.stop());
      setError(err.message || 'The recording could not be started.');
      setStage('setup');
    }
  };

  const onStart = async () => {
    setError('');
    if (pickArea && source !== 'camera') {
      try {
        const stream = await prepareDisplay(source, systemAudio);
        pending.current = stream;
        setStage('area');
        setBox(null);
        setTimeout(() => { if (areaVideo.current) { areaVideo.current.srcObject = stream; areaVideo.current.play().catch(() => {}); } }, 0);
      } catch (err) {
        setError(err?.name === 'NotAllowedError' ? 'Permission was refused, so there is nothing to record.' : err.message);
      }
      return;
    }
    begin();
  };

  // Area picking: drag a rectangle on the live preview, in preview pixels, then scale to the real frame.
  const pointerDown = e => {
    const r = e.currentTarget.getBoundingClientRect();
    drag.current = { x: e.clientX - r.left, y: e.clientY - r.top };
    setBox({ x: drag.current.x, y: drag.current.y, w: 0, h: 0 });
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const pointerMove = e => {
    if (!drag.current) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x2 = Math.min(Math.max(0, e.clientX - r.left), r.width), y2 = Math.min(Math.max(0, e.clientY - r.top), r.height);
    setBox({ x: Math.min(drag.current.x, x2), y: Math.min(drag.current.y, y2), w: Math.abs(x2 - drag.current.x), h: Math.abs(y2 - drag.current.y) });
  };
  const pointerUp = () => { drag.current = null; };

  const useArea = () => {
    const video = areaVideo.current, stream = pending.current;
    if (!video || !stream) return;
    const r = video.getBoundingClientRect();
    const k = video.videoWidth / r.width;
    const crop = box && box.w > 12 && box.h > 12
      ? { x: Math.round(box.x * k), y: Math.round(box.y * k), w: Math.round(box.w * k), h: Math.round(box.h * k) }
      : null;
    pending.current = null;
    begin(stream, crop);
  };

  const dropArea = () => {
    pending.current?.getTracks().forEach(t => t.stop());
    pending.current = null;
    setStage('setup');
  };

  const talk = on => { setTalking(on); session.current?.talk(on); };
  useEffect(() => {
    if (stage !== 'recording' || !pushToTalk) return;
    const down = e => { if (e.code === 'KeyT' && !e.repeat) talk(true); };
    const up = e => { if (e.code === 'KeyT') talk(false); };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [stage, pushToTalk]);

  const again = () => {
    if (result?.url) URL.revokeObjectURL(result.url);
    setResult(null); setDrive(null); setError(''); setStage('setup');
  };

  const toDrive = async () => {
    setDrive({ busy: true, pct: 0 });
    try {
      const saved = await saveToDrive(result.blob, result.name, { onProgress: p => setDrive({ busy: true, pct: p }) });
      setDrive({ busy: false, link: saved.link });
    } catch (err) {
      setDrive({ busy: false, error: err.message });
    }
  };

  if (!supported()) {
    return (
      <Frame>
        <p className="rec-note">This browser cannot record the screen. Chrome, Edge and current Safari on a computer can. Recording a screen is not available on iPhone or iPad at all.</p>
      </Frame>
    );
  }

  return (
    <Frame>
      {error && <p className="rec-error">{error}</p>}

      {stage === 'setup' && (
        <>
          <h1>Record your screen</h1>
          <p className="rec-lede">Everything happens on your device. No sign-up, no upload, no key. Pick what to record, then start.</p>

          <h2 className="rec-h">What to record</h2>
          <div className="rec-tiles">
            {Object.entries(SOURCES).map(([key, s]) => (
              <button key={key} className={`rec-tile${source === key ? ' on' : ''}`} onClick={() => setSource(key)} aria-pressed={source === key}>
                {s.label}
              </button>
            ))}
          </div>

          <h2 className="rec-h">Camera and sound</h2>
          <div className="rec-opts">
            <Toggle on={camera} set={setCamera} label={source === 'camera' ? 'Camera is the picture' : 'Show my camera in a circle'} lock={source === 'camera'} />
            {camera && source !== 'camera' && (
              <div className="rec-sub">
                <Pills value={corner} set={setCorner} options={BUBBLE_CORNERS} />
                <Pills value={bubbleSize} set={setBubbleSize} options={Object.keys(BUBBLE_SIZES)} />
              </div>
            )}
            <Toggle on={mic} set={setMic} label="Record my microphone" />
            {mic && <Toggle on={pushToTalk} set={setPushToTalk} label="Hold T to talk, silent otherwise" />}
            {pushToTalk && <p className="rec-small">Hold to talk only hears the key while this Studio tab is in front. There is a hold button on the recording bar for the rest of the time.</p>}
            {source !== 'camera' && <Toggle on={systemAudio} set={setSystemAudio} label="Record the sound from the page" />}
            {systemAudio && source !== 'camera' && <p className="rec-small">Chrome and Edge only offer page sound when you share a tab and tick the sound box in the picker.</p>}
          </div>

          <h2 className="rec-h">Before and after</h2>
          <div className="rec-opts">
            {source !== 'camera' && <Toggle on={pickArea} set={setPickArea} label="Choose an area after I pick the screen" />}
            <label className="rec-field">
              <span>Countdown</span>
              <Pills value={countdown} set={setCountdown} options={[0, 3, 5]} render={n => (n === 0 ? 'None' : `${n}s`)} />
            </label>
            <label className="rec-field">
              <span>Stop by itself after</span>
              <Pills value={stopAfter} set={setStopAfter} options={STOP_AFTER} render={n => (n === 0 ? 'Never' : `${n} min`)} />
            </label>
          </div>

          <div className="rec-actions">
            <button className="btn" onClick={onStart}>Start recording</button>
            <a className="btn ghost" href="#/">Back</a>
          </div>

          <p className="rec-note">
            What a web page cannot do: draw on a live page, blur part of someone else's page, or follow your clicks across tabs. Those need the
            {' '}<a href="https://github.com/heysuryansh/studio/tree/main/extension">Studio companion extension</a>.
          </p>
        </>
      )}

      {stage === 'area' && (
        <>
          <h1>Drag the part you want</h1>
          <p className="rec-lede">Drag a rectangle on the picture below. Start with nothing selected to record all of it.</p>
          <div className="rec-area" onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp}>
            <video ref={areaVideo} muted playsInline />
            {box && box.w > 4 && <div className="rec-box" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />}
          </div>
          <div className="rec-actions">
            <button className="btn" onClick={useArea}>{box && box.w > 12 ? 'Record this area' : 'Record all of it'}</button>
            <button className="btn ghost" onClick={dropArea}>Cancel</button>
          </div>
        </>
      )}

      {stage === 'counting' && <div className="rec-count"><span>{count}</span></div>}

      {stage === 'recording' && (
        <>
          <div className="rec-bar">
            <span className="rec-dot" aria-hidden="true" />
            <b>{paused ? 'Paused' : 'Recording'}</b>
            <span className="rec-time">{clock(seconds)}</span>
            {stopAfter > 0 && <span className="rec-small">stops at {clock(stopAfter * 60)}</span>}
          </div>
          <video className="rec-preview" ref={preview} muted playsInline />
          <div className="rec-actions">
            <button className="btn" onClick={finish}>Stop and keep it</button>
            <button className="btn ghost" onClick={() => { paused ? session.current?.resume() : session.current?.pause(); setPaused(!paused); }}>
              {paused ? 'Carry on' : 'Pause'}
            </button>
            {session.current?.hasMic && !pushToTalk && (
              <button className="btn ghost" onClick={() => { const next = !micOff; setMicOff(next); session.current?.muteMic(next); }}>
                {micOff ? 'Unmute microphone' : 'Mute microphone'}
              </button>
            )}
            {pushToTalk && (
              <button
                className={`btn ghost${talking ? ' talking' : ''}`}
                onPointerDown={() => talk(true)} onPointerUp={() => talk(false)} onPointerLeave={() => talk(false)}
              >
                {talking ? 'Listening' : 'Hold to talk'}
              </button>
            )}
            <button className="btn ghost" onClick={() => { session.current?.cancel(); session.current = null; setStage('setup'); }}>Throw it away</button>
          </div>
        </>
      )}

      {stage === 'done' && result && (
        <>
          <h1>Your recording</h1>
          <p className="rec-lede">{result.width} by {result.height}, {result.ext.toUpperCase()}. It is on your device already. Nothing was sent anywhere.</p>
          <video className="rec-preview" src={result.url} controls playsInline />
          <div className="rec-actions">
            <a className="btn" href={result.url} download={result.name}>Download</a>
            {driveReady() && !drive?.link && (
              <button className="btn ghost" onClick={toDrive} disabled={drive?.busy}>
                {drive?.busy ? `Saving ${Math.round((drive.pct || 0) * 100)}%` : 'Save to Google Drive'}
              </button>
            )}
            <button className="btn ghost" onClick={again}>Record again</button>
          </div>
          {drive?.link && <p className="rec-ok">Saved to your Drive. <a href={drive.link} target="_blank" rel="noreferrer">Open the link</a></p>}
          {drive?.error && <p className="rec-error">{drive.error}</p>}
          {!driveReady() && <p className="rec-small">Saving to Google Drive is off on this build. The site owner turns it on with a Google client ID.</p>}
        </>
      )}
    </Frame>
  );
}

const Frame = ({ children }) => (
  <div className="rec">
    <header className="home-top">
      <a className="brand" href="#/">
        <span className="mark" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="6" stroke="#fff" strokeWidth="1.5" /><path d="M6.6 5.6v4.8L10.4 8z" fill="#fff" /></svg>
        </span>
        Studio
      </a>
      <nav><a href="#/make">Make a reel</a><a href="#/play/Main">Case study</a></nav>
    </header>
    <main className="rec-main">{children}</main>
  </div>
);

const Toggle = ({ on, set, label, lock }) => (
  <label className={`rec-toggle${lock ? ' lock' : ''}`}>
    <input type="checkbox" checked={lock ? true : on} disabled={lock} onChange={e => set(e.target.checked)} />
    <span>{label}</span>
  </label>
);

const Pills = ({ value, set, options, render = v => v }) => (
  <div className="rec-pills">
    {options.map(o => (
      <button key={String(o)} className={`rec-pill${value === o ? ' on' : ''}`} onClick={() => set(o)} aria-pressed={value === o}>{render(o)}</button>
    ))}
  </div>
);
