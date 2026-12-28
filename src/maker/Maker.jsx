import { useEffect, useMemo, useRef, useState } from 'react';
import { ACCENTS, CAPTIONS, SHAPES, runChecks, srt } from './render.js';
import { MAX_SCENES, firstTrim, headOf, isClip, lines, reword, spread, total } from './timeline.js';
import { decode, linesFromTaps, listen, matchLines, peaks, retime } from './voice.js';
import { useDoc } from './useDoc.js';
import Editor from './Editor.jsx';
import { takeStart } from '../start.js';
import { SAMPLE, creditsText, loadImage, planFromScript, planWithAI, postText, scene } from './plan.js';
import { SCRIPT_FORMATS, DEFAULT_FORMAT } from './scriptFormats.js';
import './maker.css';
import './editor.css';

// Shown only when the site was built with a script service, so nobody meets a button that cannot work.
const AI_ON = !!(import.meta.env.VITE_SCRIPT_API_URL || window.STUDIO_AI_API_URL);
const STEPS = ['Script', 'Edit', 'Make'];
const save = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
const text = s => new Blob([s], { type: 'text/plain' });
const newId = () => 'u' + Date.now() + Math.random().toString(36).slice(2, 7);
const isVideo = f => f.type.startsWith('video/') || /\.(mp4|mov|m4v|webm|mkv)$/i.test(f.name);
// what a voice match depends on; if any of it changes, the match is out of date
const shapeOf = scenes => JSON.stringify(scenes.map(s => [s.text, s.dur, !!s.join]));
const EMPTY = { title: '', handle: '', shape: '9:16', caption: CAPTIONS[0], look: 'Cinematic', accent: ACCENTS[0], scenes: [], boxes: [], voice: null, music: null, voiceVolume: 1, musicVolume: 0.5, musicFrom: 0, musicIn: 0, musicOut: 1.5, matched: null };

export default function Maker() {
  const [step, setStep] = useState(0);
  const { doc, set, ...history } = useDoc(EMPTY);
  const { title, handle, shape, scenes, voice, music } = doc;
  const [script, setScript] = useState('');
  const [media, setMedia] = useState({});
  const [credits, setCredits] = useState({});
  const [formatCategory, setFormatCategory] = useState(SCRIPT_FORMATS[0].category);
  const [format, setFormat] = useState(DEFAULT_FORMAT);
  const [tone, setTone] = useState('Clear and engaging');
  const [language, setLanguage] = useState('English');
  const [duration, setDuration] = useState('30');
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const [progress, setProgress] = useState(null);
  const [made, setMade] = useState(null);
  const [recording, setRecording] = useState(false);
  const [tapping, setTapping] = useState(false);
  const [size, setSize] = useState('1080p');
  const [over, setOver] = useState(false);
  const recorder = useRef(null), stream = useRef(null), dropZone = useRef(null), clipInput = useRef(null), chosen = useRef(false), abort = useRef(null), fresh = useRef(true);
  useEffect(() => () => { if (recorder.current?.state === 'recording') recorder.current.stop(); stream.current?.getTracks().forEach(t => t.stop()); }, []);
  useEffect(() => { document.title = title ? `${title} · Studio` : 'Studio: make a video'; }, [title]);

  const secs = total(doc), delay = doc.matched ? headOf(doc) : 0, stale = !!doc.matched && doc.matched !== shapeOf(scenes);
  const checks = useMemo(() => (step === 2 && scenes.length ? runChecks(doc, media, credits, voice?.dur ? voice : null, delay) : []), [step, doc, media, credits, delay]);
  const hasClips = scenes.some(s => isClip(media[s.media]));
  const result = made?.doc === doc && made.size === size ? made : null; // any change means it has to be made again

  // Footage lives only in this tab, so ask before it is lost.
  useEffect(() => {
    if (!hasClips) return; const warn = e => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn);
  }, [hasClips]);

  // Words from the home page, or from a link, open straight in the editor with the preview playing.
  useEffect(() => {
    if (/[?&]clips\b/.test(location.hash)) { dropZone.current?.scrollIntoView({ block: 'center' }); return; }
    const s = takeStart(); if (!s) return;
    const next = planFromScript(s.title || '', s.text); if (!next.length) return;
    setScript(s.text); set({ title: s.title || '', caption: s.caption, accent: s.accent, scenes: next }); setStep(1);
    (s.pictures || []).forEach(async (p, i) => {
      if (!next[i]) return;
      try {
        const img = await loadImage(p.src), id = 'x' + i;
        setMedia(m => ({ ...m, [id]: img })); setCredits(c => ({ ...c, [id]: p.credit })); patch(next[i].id, { media: id }, 'start');
      } catch { /* the scene still works as words only */ }
    });
  }, []);

  const patch = (id, p, key) => set(d => ({ scenes: d.scenes.map(s => (s.id === id ? { ...s, ...p } : s)) }), key);
  const toScript = () => { const now = lines(doc).map(l => l.text.trim()).filter(Boolean).join('\n'); if (now) setScript(now); setNote(''); setStep(0); };

  async function makePlan(ai) {
    setNote('');
    if (!script.trim()) { if (hasClips) setStep(1); else setNote('Write a line or two first.'); return; }
    try {
      setBusy(ai ? 'Asking the AI for a plan…' : '');
      const next = ai ? await planWithAI({ title, script, format, tone, language, duration: Number(duration) }) : planFromScript(title, script);
      if (!next.length) { setNote('Write a line or two first.'); return; }
      set(d => ({ scenes: d.scenes.length ? reword(d, media, next) : next })); setStep(1);
    } catch (e) { setNote(e.message || 'That did not work.'); }
    finally { setBusy(''); }
  }

  async function useFile(sceneId, f) {
    setNote('');
    try {
      const id = newId(), sc = scenes.find(s => s.id === sceneId);
      if (isVideo(f)) {
        setBusy(`Reading ${f.name}…`);
        const clip = await (await import('./clips.js')).readClip(f), dur = Math.min(clip.duration, sc.dur);
        setMedia(m => ({ ...m, [id]: clip })); patch(sceneId, { media: id, speed: 1, dur: Math.round(dur * 100) / 100, in: Math.round(Math.max(0, (clip.duration - dur) / 2) * 100) / 100 });
      } else { const img = await loadImage(URL.createObjectURL(f)); setMedia(m => ({ ...m, [id]: img })); patch(sceneId, { media: id }); }
    } catch (err) { setNote(`${f.name}: ${err.message}`); }
    setBusy('');
  }
  async function useFree(sceneId, r) {
    const img = await loadImage(r.url, true);
    setMedia(m => ({ ...m, [r.id]: img })); setCredits(c => ({ ...c, [r.id]: r.credit })); patch(sceneId, { media: r.id });
  }

  // Many clips at once: shared out over the lines if there are words waiting for pictures, or one after another.
  async function addClips(fileList) {
    const { inOrder, readClip } = await import('./clips.js');
    const files = inOrder([...fileList].filter(isVideo)); if (!files.length) { setNote('Those are not video files. Photos can be added to a scene in the editor.'); return; }
    setNote('');
    const typed = scenes.length ? scenes : planFromScript(title, script), fill = typed.length > 0 && typed.every(s => !media[s.media]);
    const space = fill ? MAX_SCENES : MAX_SCENES - scenes.length, got = [], bad = [];
    for (const [k, f] of files.slice(0, space).entries()) {
      setBusy(`Reading clip ${k + 1} of ${Math.min(space, files.length)}…`);
      try { got.push({ media: newId(), clip: await readClip(f) }); } catch { bad.push(f.name); }
    }
    setBusy('');
    if (got.length) {
      setMedia(m => ({ ...m, ...Object.fromEntries(got.map(c => [c.media, c.clip])) }));
      // a few clips open whole, ready to trim; a pile of long ones opens as short picks from their middles
      const whole = got.reduce((a, c) => a + c.clip.duration, 0) <= 60, plain = c => ({ ...scene('', 0), media: c.media });
      set(d => ({
        scenes: fill ? spread(typed.map(s => ({ ...s, via: null })), got, plain).slice(0, MAX_SCENES) : [...d.scenes, ...got.map(c => ({ ...plain(c), ...(whole ? { in: 0, speed: 1, dur: Math.floor(c.clip.duration * 100) / 100 } : firstTrim(c.clip)) }))],
        // footage wants captions over it and its own colours, unless a look was already picked
        ...(!chosen.current && !hasClips ? { caption: d.caption === 'Big type' ? 'Karaoke' : d.caption, look: 'Plain' } : {})
      }));
      setStep(1);
    }
    setNote([bad.length && `Could not open ${bad.slice(0, 3).join(', ')}${bad.length > 3 ? ` and ${bad.length - 3} more` : ''}. iPhone clips open best in Safari, or in Chrome on a Mac.`, files.length > space && `A video holds up to ${MAX_SCENES} clips, so ${files.length - space} were left out.`].filter(Boolean).join(' '));
  }
  const drop = { onDragOver: e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setOver(true); } }, onDragLeave: () => setOver(false), onDrop: e => { if (!e.dataTransfer.files.length) return; e.preventDefault(); setOver(false); addClips(e.dataTransfer.files); } };

  async function setAudio(kind, file) {
    const asset = { blob: file, url: URL.createObjectURL(file), name: file.name };
    setNote(''); setTapping(false); set(kind === 'voice' ? { voice: asset, matched: null } : { music: asset, musicFrom: 0 });
    try {
      const b = await decode(file), full = { ...asset, dur: b.duration, peaks: peaks(b), ...(kind === 'voice' ? { heard: listen(b.getChannelData(0), b.sampleRate) } : {}) };
      set(d => (d[kind]?.url === asset.url ? { [kind]: full } : {}), kind);
    } catch (e) { set({ [kind]: null }); setNote(e.message); }
  }
  const plainTimes = ss => ss.map(s => ({ ...s, times: undefined }));

  // Moves every cut and caption to where the voice says its line.
  const spoken = lines(doc).filter(l => l.text.trim()).map(l => l.text);
  function follow(taps) {
    setTapping(false); setNote('');
    if (!spoken.length) { setNote('Write the lines the voice says under Script first.'); return false; }
    const found = taps ? linesFromTaps(spoken, taps, voice.heard) : matchLines(spoken, voice.heard);
    if (!found) { setNote('Could not tell the lines apart in this recording. Try tapping along instead.'); return false; }
    const next = retime(doc, media, found, voice.dur).scenes;
    set({ scenes: next, matched: shapeOf(next) }); return true;
  }

  async function record() {
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('Voice recording is not supported in this browser. Try a current Chrome, Edge or Safari over HTTPS.');
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true }), bits = [], r = new MediaRecorder(mic);
      stream.current = mic; recorder.current = r;
      r.ondataavailable = e => { if (e.data.size) bits.push(e.data); };
      r.onstop = () => {
        const blob = new Blob(bits, { type: r.mimeType || 'audio/webm' });
        if (blob.size) setAudio('voice', new File([blob], `voiceover.${blob.type.includes('mp4') ? 'm4a' : 'webm'}`, { type: blob.type }));
        mic.getTracks().forEach(t => t.stop()); stream.current = null; setRecording(false);
      };
      r.start(); setRecording(true); setNote('Recording. Read your lines, then stop.');
    } catch (e) { setNote(e.message || 'Microphone access was not available.'); }
  }

  async function make() {
    setNote(''); setMade(null); setProgress(0); abort.current = new AbortController();
    const audio = { voice, music, voiceVolume: doc.voiceVolume, musicVolume: doc.musicVolume, musicFrom: doc.musicFrom, musicIn: doc.musicIn, musicOut: doc.musicOut, delay };
    try {
      const { exportVideo } = await import('./export.js');
      const { blob, cover, notes, W, H } = await exportVideo(doc, media, setProgress, abort.current.signal, audio, size);
      if (notes.length) setNote(notes.join(' '));
      setMade({ doc, size, blob, cover, W, H, silent: !voice && !music && !scenes.some(s => media[s.media]?.sound && s.volume !== 0), url: URL.createObjectURL(blob) });
    } catch (e) { if (e.name !== 'AbortError') setNote(e.message || 'The video could not be made in this browser.'); }
    finally { setProgress(null); }
  }

  const slug = (title || scenes.find(s => s.text.trim())?.text || 'reel').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'reel';
  const picker = <input ref={clipInput} type="file" accept="video/*,.mov,.mkv" multiple hidden aria-label="Choose clips" onChange={e => { const f = [...e.target.files]; e.target.value = ''; addClips(f); }} />;

  if (step === 1) {
    const lib = { id: newId, pickClips: () => clipInput.current.click(), useFile, useFree, setAudio, dropVoice: () => { setTapping(false); set({ voice: null, matched: null, scenes: plainTimes(scenes) }); }, spoken, follow, tapping, setTapping, record, stopRecord: () => recorder.current?.stop(), recording, chose: () => { chosen.current = true; } };
    return <div className={'mk mk-editing' + (over ? ' over' : '')} {...drop}>{picker}<Editor doc={doc} set={set} {...history} media={media} credits={credits} lib={lib} busy={busy} note={note} setNote={setNote} stale={stale} delay={delay} fresh={fresh.current && !(fresh.current = false)} onBrief={toScript} onMake={() => { setNote(''); setStep(2); if (!result) make(); }} /></div>;
  }
  return (
    <div className="mk">
      <header className="mk-bar">
        <a href="#/" className="mk-back">← Studio</a>
        <ol className="mk-steps">{STEPS.map((s, i) => <li key={s} className={i === step ? 'on' : i < step ? 'done' : ''}><button disabled={(i > 0 && !scenes.length) || progress !== null} onClick={() => (i === 0 ? toScript() : setStep(i))}><span>{i + 1}</span>{s}</button></li>)}</ol>
        <span className="mk-local">Made on your device. Nothing is uploaded.</span>
      </header>
      <main className={'mk-main' + (step === 0 ? ' one' : '')}>
        <section className="mk-work">
          {picker}
          {step === 0 && <>
            <h1>What is the video about?</h1>
            <p className="mk-sub">Write the words you want on screen. Each line or sentence becomes a scene. <button className="mk-link" onClick={() => { set({ title: SAMPLE.title }, 'title'); setScript(SAMPLE.script); }}>Fill in an example</button></p>
            <label>Title (optional) <input value={title} onChange={e => set({ title: e.target.value }, 'title')} maxLength={60} placeholder="Shown on the first scene" /></label>
            <label>Script <textarea rows={7} value={script} onChange={e => setScript(e.target.value)} maxLength={4000} /></label>
            <div className="mk-row">
              <label>Your handle (optional) <input value={handle} onChange={e => set({ handle: e.target.value.replace(/\s/g, '') }, 'handle')} maxLength={30} placeholder="yourname" /></label>
              <div className="mk-field"><span>Shape</span><div className="mk-seg">{Object.keys(SHAPES).map(s => <button key={s} className={s === shape ? 'on' : ''} onClick={() => set({ shape: s })}>{s}</button>)}</div></div>
            </div>
            <div className="mk-actions"><button className="mk-primary" onClick={() => makePlan(false)}>{scenes.length ? 'Back to the edit' : 'Start editing'}</button></div>
            {!hasClips && <section ref={dropZone} className={'mk-drop' + (over ? ' over' : '')} {...drop}>
              <div><h2>Have footage? Start from your clips</h2><p>Pick up to {MAX_SCENES} at once. They open on a timeline, ready to trim, and any script above is shared across them.</p></div>
              <button className="mk-ghost" disabled={!!busy} onClick={() => clipInput.current.click()}>{busy || 'Choose clips'}</button>
            </section>}
            {AI_ON && <section className="mk-ai">
              <div className="mk-ai-heading"><div><h2>Write the plan with AI</h2><p>Choose a format and let AI turn your idea into a scene-by-scene script.</p></div><span className="mk-ai-tag">100+ formats</span></div>
              <label>Script format
                <select value={formatCategory} onChange={e => { setFormatCategory(e.target.value); const group = SCRIPT_FORMATS.find(g => g.category === e.target.value); if (group && !group.items.includes(format)) setFormat(group.items[0]); }}>
                  {SCRIPT_FORMATS.map(group => <option key={group.category} value={group.category}>{group.category}</option>)}
                </select>
              </label>
              <label>Format
                <select value={format} onChange={e => setFormat(e.target.value)}>
                  {SCRIPT_FORMATS.find(group => group.category === formatCategory)?.items.map(item => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
              <div className="mk-row">
                <label>Tone
                  <select value={tone} onChange={e => setTone(e.target.value)}>{['Clear and engaging','Conversational','Cinematic','Warm and personal','Witty','Authoritative','Inspirational','Documentary','Playful','Dramatic','Minimal and thoughtful'].map(x => <option key={x}>{x}</option>)}</select>
                </label>
                <label>Language
                  <select value={language} onChange={e => setLanguage(e.target.value)}>{['English','Hindi','Hinglish','Spanish','French','German','Portuguese','Japanese','Korean','Arabic'].map(x => <option key={x}>{x}</option>)}</select>
                </label>
              </div>
              <label>Target duration
                <select value={duration} onChange={e => setDuration(e.target.value)}>{[['15','15 seconds'],['30','30 seconds'],['45','45 seconds'],['60','1 minute'],['90','90 seconds'],['120','2 minutes'],['180','3 minutes']].map(([v,l]) => <option key={v} value={v}>{l}</option>)}</select>
              </label>
              <p className="mk-fine">AI requests go through Studio's secure generation service. Your script is sent to the AI provider to create the plan. No visitor API key is needed.</p>
              <div className="mk-actions"><button className="mk-ghost" onClick={() => makePlan(false)}>Plan without AI</button><button className="mk-primary" disabled={!!busy} onClick={() => makePlan(true)}>{busy || 'Generate script with AI'}</button></div>
            </section>}
          </>}
          {step === 2 && <>
            <h1>{result ? 'Your video is ready' : progress !== null ? 'Making your video' : 'Check, then make'}</h1>
            <p className="mk-sub">{result ? `${secs.toFixed(1)} seconds, ${result.W} × ${result.H}, ${(result.blob.size / 1048576).toFixed(1)} MB, MP4.` : 'These are measured on your video, not assumed.'}</p>
            {result && <div className="mk-go"><button className="mk-primary" onClick={() => save(result.blob, `${slug}.mp4`)}>Download video</button><button className="mk-ghost" onClick={() => setStep(1)}>Change something</button></div>}
            {progress !== null && <div className="mk-progress" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin="0" aria-valuemax="100"><div style={{ width: progress * 100 + '%' }} /><span>Making your video… {Math.round(progress * 100)}%</span><button className="mk-link" onClick={() => abort.current?.abort()}>Stop</button></div>}
            {progress === null && <div className="mk-size"><div className="mk-seg" role="group" aria-label="Size">{[['1080p', '1080p'], ['2K', '2K, sharper and larger']].map(([v, l]) => <button key={v} className={v === size ? 'on' : ''} aria-pressed={v === size} onClick={() => setSize(v)}>{l}</button>)}</div>{!result && <><button className="mk-primary" onClick={make}>Make the video</button><button className="mk-ghost" onClick={() => setStep(1)}>Back to the edit</button></>}</div>}
            <ul className="mk-checks">{checks.map(c => <li key={c.name} className={c.ok ? 'ok' : 'no'}><i aria-hidden="true">{c.ok ? '✓' : '!'}</i><div><b>{c.name}</b>{c.note && <span>{c.note}</span>}</div></li>)}</ul>
            {result && <div className="mk-deliver">
              <button className="mk-ghost" onClick={() => save(result.cover, `${slug}-cover.jpg`)}>Cover image</button>
              {!!spoken.length && <button className="mk-ghost" onClick={() => save(text(srt(doc)), `${slug}-captions.srt`)}>Captions file</button>}
              <button className="mk-ghost" onClick={() => save(text(postText(doc)), `${slug}-post.txt`)}>Post text</button>
              <button className="mk-ghost" onClick={() => save(text(creditsText(doc, credits)), `${slug}-credits.txt`)}>Credits</button>
            </div>}
            {result?.silent && <p className="mk-fine">This one is silent. Add a voice or music in the editor, then make it again.</p>}
          </>}
          {note && <p className="mk-warn" role="alert">{note}</p>}
        </section>
        {step === 2 && <aside className="mk-side"><div className={'mk-preview s' + shape.replace(':', 'x') + (result ? '' : ' empty')}>{result ? <video src={result.url} controls loop playsInline /> : <p>{progress !== null ? 'Your video appears here' : ''}</p>}</div></aside>}
      </main>
    </div>
  );
}
