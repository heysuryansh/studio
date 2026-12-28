import { useEffect, useRef, useState } from 'react';
import { ACCENTS, CAPTIONS, FONTS, LOOKS, PAPERS, SHAPES, drawFrame } from './render.js';
import { TRANSITIONS } from './transitions.js';
import { MAX_SCENES, MAX_STILL, SPEEDS, clipTime, cut, fitTrim, isClip, joinSecs, lines, moveScene, removeScene, startOf, total } from './timeline.js';
import { durFor, searchFree } from './plan.js';
import Stage from './Stage.jsx';
import Timeline from './Timeline.jsx';
import TapAlong from './TapAlong.jsx';
import ClipEditor, { Num, Range } from './ClipEditor.jsx';

const I = { // 20 by 20 line icons
  back: 'M12 4l-6 6 6 6',
  script: 'M4 5h12M4 9h12M4 13h7', clips: 'M3 5h14v10H3zM10 7.5v5M7.5 10h5', text: 'M5 5h10M10 5v11', voice: 'M10 3v8M7 6v3a3 3 0 006 0V6a3 3 0 00-6 0M4.5 9.500a5.5 5.5 0 0011 0M10 15v2.5', music: 'M7 15V5l9-2v10M7 15a2 2 0 11-4 0 2 2 0 014 0M16 13a2 2 0 11-4 0 2 2 0 014 0', style: 'M10 3l1.8 5.200L17 10l-5.2 1.800L10 17l-1.8-5.200L3 10l5.2-1.800z', shape: 'M6 3h8v14H6z',
  split: 'M10 2v16M6 5H3v10h3M14 5h3v10h-3', speed: 'M10 10l3.5-3.500M4 15a8 8 0 1112 0', volume: 'M3 8v4h3l4 3V5L6 8zM13 7.500a4 4 0 010 5M15.5 5a7.5 7.5 0 010 10', slip: 'M7 6l-4 4 4 4M13 6l4 4-4 4M10 4v12', caption: 'M3 5h14v10H3zM6 12h8', copy: 'M7 7h10v10H7zM13 7V3H3v10h4', replace: 'M4 8h11l-3-3M16 12H5l3 3', order: 'M6 4v12l-3-3M14 16V4l3 3', trash: 'M4 6h12M8 6V4h4v2M6 6l.8 11h6.400L14 6', length: 'M3 6v8M17 6v8M5 10h10', edit: 'M4 16l1-4 8-8 3 3-8 8z', look: 'M10 3a7 7 0 100 14V3z', time: 'M10 3a7 7 0 100 14 7 7 0 000-14M10 6v4l3 2', match: 'M3 10h2l2-5 3 10 3-7 2 2h2', fade: 'M3 16L17 4v12z', undo: 'M7 5L3 9l4 4M3 9h9a4 4 0 010 8h-2', redo: 'M13 5l4 4-4 4M17 9H8a4 4 0 000 8h2', play: 'M6 4l10 6-10 6z', pause: 'M7 4v12M13 4v12'
};
export const Icon = ({ name }) => <svg className={'ic ' + name} width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={I[name]} /></svg>;
const Chips = ({ all, on, set, label }) => <div className="mk-chips" role="group" aria-label={label}>{all.map(c => { const [v, l] = Array.isArray(c) ? c : [c, c]; return <button type="button" key={v} aria-pressed={v === on} className={v === on ? 'on' : ''} onClick={() => set(v)}>{l}</button>; })}</div>;
const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

// One transition, playing between the two real pictures on either side of the cut.
function Tile({ name, a, b, on, onPick, plan, media }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current, ctx = c.getContext('2d'), still = window.matchMedia('(prefers-reduced-motion: reduce)').matches; let raf, live = true;
    const mini = { ...plan, boxes: [], caption: 'Minimal', scenes: [{ ...a, text: '', title: '', join: false, via: null, dur: 1 }, { ...b, text: '', title: '', join: false, via: name === 'Cut' ? null : name, viaSecs: TRANSITIONS[name]?.secs, dur: 1 }] };
    const draw = now => { if (!live) return; drawFrame(ctx, mini, media, still ? 1 : 0.35 + ((now / 1000) % 1.3)); if (!still) raf = requestAnimationFrame(draw); };
    raf = requestAnimationFrame(draw); return () => { live = false; cancelAnimationFrame(raf); };
  }, [name, a, b, media, plan.look]);
  const [W, H] = SHAPES[plan.shape], k = 96 / Math.max(W, H);
  return <button type="button" className={'ed-tile' + (on ? ' on' : '')} aria-pressed={on} onClick={onPick}><canvas ref={ref} width={W * k * 2} height={H * k * 2} style={{ width: W * k, height: H * k }} /><span>{name}</span></button>;
}

export default function Editor({ doc, set, undo, redo, canUndo, canRedo, media, credits, lib, busy, note, setNote, stale, delay, fresh, onBrief, onMake }) {
  const { scenes, boxes, voice, music } = doc, [sel, setSel] = useState(null), [tool, setTool] = useState(null), [playing, setPlaying] = useState(false), [strips, setStrips] = useState({}), [find, setFind] = useState(null);
  const player = useRef({}), tl = useRef(null), clockRef = useRef(null), file = useRef(null), voiceFile = useRef(null), musicFile = useRef(null), sheet = useRef(null);
  const plan = doc, secs = total(plan), hasClips = scenes.some(s => isClip(media[s.media]));
  const i = scenes.findIndex(s => s.id === sel?.id), s = scenes[i], clip = s && isClip(media[s.media]) ? media[s.media] : null, box = sel?.kind === 'text' && boxes.find(b => b.id === sel.id);
  const line = s && lines(plan).find(l => i >= l.first && i <= l.last), head = line && scenes[line.first];
  const audio = { voice, music, voiceVolume: doc.voiceVolume, musicVolume: doc.musicVolume, musicFrom: doc.musicFrom, musicIn: doc.musicIn, musicOut: doc.musicOut, delay };

  // stills for the tracks, one clip at a time so the page stays quick
  useEffect(() => {
    const todo = scenes.map(s => media[s.media]).find(m => isClip(m) && !strips[m.src]); if (!todo) return; let live = true;
    import('./clips.js').then(m => m.filmstrip(todo, Math.min(24, Math.max(6, Math.round(todo.duration))))).catch(() => []).then(x => { if (live) setStrips(o => ({ ...o, [todo.src]: x.length ? x : [todo.poster.src] })); });
    return () => { live = false; };
  }, [scenes, media, strips]);

  // what is chosen may have gone, after an undo or a delete
  useEffect(() => { if ((['clip', 'line', 'join'].includes(sel?.kind) && !s) || (sel?.kind === 'text' && !box) || (sel?.kind === 'voice' && !voice) || (sel?.kind === 'music' && !music)) { setSel(null); setTool(null); } });
  const select = next => {
    if (next && next.kind === sel?.kind && next.id === sel?.id) return;
    setSel(next); setFind(null); setNote('');
    setTool(next?.kind === 'join' ? 'join' : next?.kind === 'line' ? 'caption' : null);
    if (next && ['clip', 'line'].includes(next.kind)) { const k = scenes.findIndex(x => x.id === next.id), a = startOf(plan, k), t = player.current.time(); if (t < a || t >= a + scenes[k].dur) player.current.seek(a + 0.01); }
    if (next?.kind === 'join') player.current.seek(startOf(plan, scenes.findIndex(x => x.id === next.id)));
  };
  const patch = (id, p, key) => set(d => ({ scenes: d.scenes.map(x => (x.id === id ? { ...x, ...p } : x)) }), key && key + id);
  const patchBox = (id, p, key) => set(d => ({ boxes: d.boxes.map(b => (b.id === id ? { ...b, ...p } : b)) }), key && key + id);
  const close = () => { setTool(null); setFind(null); if (['join', 'line'].includes(sel?.kind)) setSel(null); };

  function split() {
    const t = player.current.time(); let k = 0, a = 0; while (k < scenes.length - 1 && t >= a + scenes[k].dur) a += scenes[k++].dur;
    if (t - a < 0.2 || a + scenes[k].dur - t < 0.2) { setNote('Slide the tracks so the line in the middle is inside the clip, not at its edge.'); return; }
    if (scenes.length >= MAX_SCENES) { setNote(`A video holds up to ${MAX_SCENES} clips.`); return; }
    const id = lib.id(); setNote(''); set({ scenes: scenes.flatMap((x, n) => (n === k ? cut(x, t - a, id) : [x])) }); setSel({ kind: 'clip', id });
  }
  const remove = () => {
    if (box) set({ boxes: boxes.filter(b => b.id !== box.id) }); else if (sel?.kind === 'music') set({ music: null }); else if (sel?.kind === 'voice') lib.dropVoice(); else if (s && scenes.length > 1) set({ scenes: removeScene(scenes, s.id) }); else return;
    setSel(null); setTool(null);
  };
  const double = () => { const id = lib.id(); if (box) { set({ boxes: [...boxes, { ...box, id, y: Math.min(0.9, box.y + 0.12) }] }); setSel({ kind: 'text', id }); } else if (scenes.length < MAX_SCENES) { set({ scenes: scenes.flatMap(x => (x.id === s.id ? [x, { ...x, id, title: '', times: undefined, via: null }] : [x])) }); setSel({ kind: 'clip', id }); } };
  const addText = () => { const id = lib.id(), t = player.current.time(); player.current.pause(); set({ boxes: [...boxes, { id, text: '', x: 0.5, y: 0.24, size: 58, font: 'Clean', color: '#222222', bg: '#ffffff', from: t < 0.3 ? 0 : Math.round(t * 10) / 10, to: null }] }); setSel({ kind: 'text', id }); setTool('words'); };
  const setVia = (name, all) => {
    const via = name === 'Cut' ? null : name, viaSecs = TRANSITIONS[name]?.secs || 0.4;
    set({ scenes: scenes.map((x, k) => (k && (all || x.id === s.id) ? { ...x, via, viaSecs: all ? s.viaSecs || viaSecs : viaSecs } : x)) });
    if (!all) { const at = startOf(plan, i); setTimeout(() => player.current.play(Math.max(0, at - 0.7), at + 0.8), 60); }
  };
  const lookUp = async q => { setFind({ q, results: [], loading: true }); try { const results = await searchFree(q); setFind({ q, results, error: results.length ? '' : 'No free pictures found for that. Try other words.' }); } catch (e) { setFind({ q, results: [], error: e.message }); } };

  useEffect(() => {
    const key = e => {
      if (e.key === 'Escape') { if (tool) close(); else setSel(null); return; }
      if (e.target.closest('input, textarea, select, [role=slider]')) return; const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); (e.shiftKey ? redo : undo)(); }
      else if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); player.current.toggle(); }
      else if (!mod && e.key.toLowerCase() === 's') split(); else if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); remove(); }
    };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  });
  useEffect(() => { if (tool) sheet.current?.querySelector('textarea')?.focus(); }, [tool, sel?.id]);

  // --- which tools, for what is chosen ---
  const T = (name, label, go, more = {}) => ({ name, label, go: go || (() => setTool(name)), ...more });
  const bar = !sel ? [
    T('script', 'Script', onBrief), T('clips', 'Clips', () => lib.pickClips(), { off: !!busy }), T('text', 'Text', addText), T('voice', 'Voice', () => (voice ? select({ kind: 'voice' }) : setTool('voice'))), T('music', 'Music', () => (music ? select({ kind: 'music' }) : musicFile.current.click())), T('split', 'Split', split), T('style', 'Style'), T('shape', 'Shape')
  ] : sel.kind === 'clip' && s ? [
    T('split', 'Split', split), ...(clip ? [T('speed', 'Speed'), T('volume', 'Volume', null, { off: !clip.sound }), T('slip', 'Slip')] : [T('length', 'Length')]), T('caption', 'Caption'), T('order', 'Move', null, { off: scenes.length < 2 }), T('copy', 'Duplicate', double, { off: scenes.length >= MAX_SCENES }), T('replace', media[s.media] ? 'Replace' : 'Add picture', null, { off: !!busy }), T('trash', 'Delete', remove, { off: scenes.length < 2 })
  ] : sel.kind === 'text' && box ? [T('edit', 'Edit', () => setTool('words')), T('look', 'Look', () => setTool('boxlook')), T('time', 'Timing', () => setTool('boxtime')), T('copy', 'Duplicate', double), T('trash', 'Delete', remove)]
    : sel.kind === 'voice' && voice ? [T('match', 'Match cuts', () => setTool('match')), T('volume', 'Volume', () => setTool('voicevol')), T('replace', 'Replace', () => setTool('voice')), T('trash', 'Delete', remove)]
      : sel.kind === 'music' && music ? [T('volume', 'Volume', () => setTool('musicvol')), T('slip', 'Start point', () => setTool('musicfrom')), T('fade', 'Fade', () => setTool('musicfade')), T('replace', 'Replace', () => musicFile.current.click()), T('trash', 'Delete', remove)] : [];

  const near = head && ((head.text || '').split(/\s+/).filter(w => w.length > 3).slice(0, 3).join(' '));
  const panel = {
    join: s && i > 0 && (() => { const long = Math.min(scenes[i - 1].dur, s.dur); return ['How the picture changes here', <>
      <div className="ed-tiles">{['Cut', ...Object.keys(TRANSITIONS)].map(n => <Tile key={n} name={n} a={scenes[i - 1]} b={s} on={(s.via || 'Cut') === n} onPick={() => setVia(n)} plan={plan} media={media} />)}</div>
      {s.via && <Range label="How long" value={joinSecs(plan, i)} min={0.1} max={Math.min(1.5, long)} step={0.05} show={joinSecs(plan, i).toFixed(2) + ' s'} onSet={v => patch(s.id, { viaSecs: v }, 'via')} />}
      {scenes.length > 2 && <button type="button" className="mk-link" onClick={() => { setVia(s.via || 'Cut', true); setNote(`${s.via || 'Cut'} is now used between every clip.`); }}>Use {s.via || 'Cut'} between every clip</button>}
    </>]; })(),
    caption: s && ['Caption', <>
      {s.join && i > 0 ? <p className="mk-fine">This clip carries on the words before it. <button type="button" className="mk-link" onClick={() => patch(s.id, { join: false, text: '' })}>Give it its own words</button></p> : <>
        <textarea rows={2} value={s.text} placeholder="Words for this clip" aria-label="Caption" onChange={e => patch(s.id, { text: e.target.value, times: undefined, ...(clip ? {} : { dur: Math.max(s.dur, durFor(e.target.value)) }) }, 'text')} />
        {i > 0 && !s.text.trim() && <button type="button" className="mk-link" onClick={() => patch(s.id, { join: true, text: '' })}>Carry on the words from the clip before</button>}</>}
      <p className="mk-fine">Captions are read out word by word. For words that stay put, use Text.</p>
    </>],
    speed: clip && ['Speed', <Chips label="Speed" all={SPEEDS.map(x => [x, x + '×'])} on={s.speed || 1} set={v => { const used = clipTime(s, s.dur) - (s.in || 0); patch(s.id, fitTrim({ in: s.in || 0, speed: v, dur: used / v }, clip)); }} />],
    volume: clip && ['Clip sound', <>
      <Range label="Volume" value={s.volume ?? 1} max={2} step={0.05} show={Math.round((s.volume ?? 1) * 100) + '%'} onSet={v => patch(s.id, { volume: v }, 'vol')} />
      <Range label="Fade in" value={s.fadeIn || 0} max={Math.min(3, s.dur / 2)} step={0.1} show={(s.fadeIn || 0).toFixed(1) + ' s'} onSet={v => patch(s.id, { fadeIn: v }, 'fin')} />
      <Range label="Fade out" value={s.fadeOut || 0} max={Math.min(3, s.dur / 2)} step={0.1} show={(s.fadeOut || 0).toFixed(1) + ' s'} onSet={v => patch(s.id, { fadeOut: v }, 'fout')} />
      {scenes.length > 1 && <button type="button" className="mk-link" onClick={() => { set({ scenes: scenes.map(x => ({ ...x, volume: s.volume ?? 1 })) }); setNote('Every clip now has this volume.'); }}>Use this volume for every clip</button>}
    </>],
    slip: clip && ['Slip', <ClipEditor s={s} clip={clip} strip={strips[clip.src]} shape={doc.shape} onChange={(p, k) => patch(s.id, p, k)} onShow={() => player.current.seek(startOf(plan, i) + 0.01)} />],
    length: s && ['Length', <Num label="Seconds" value={s.dur} min={0.5} max={MAX_STILL} onSet={v => patch(s.id, { dur: Math.round(v * 100) / 100 })} />],
    order: s && ['Tap where this clip should go', <div className="ed-order">{scenes.map((x, k) => { const m = media[x.media]; return <button type="button" key={x.id} className={k === i ? 'on' : ''} aria-label={k === i ? `Clip ${k + 1}, the one you are moving` : `Move to place ${k + 1}`} style={m ? { backgroundImage: `url(${m.poster?.src || m.src})` } : null} onClick={() => { if (k === i) return; const next = moveScene(scenes, i, k); set({ scenes: next }); player.current.seek(startOf({ scenes: next }, k) + 0.01); }}><b>{k + 1}</b></button>; })}</div>],
    replace: s && [media[s.media] ? 'Replace this clip' : 'Add a picture', <>
      <div className="mk-audio-actions"><button type="button" className="mk-ghost" onClick={() => file.current.click()}>From your device</button><button type="button" className="mk-ghost" onClick={() => lookUp(near || 'nature')}>Find a free picture</button></div>
      {find && <div className="mk-pick"><form onSubmit={e => { e.preventDefault(); lookUp(find.q); }}><input value={find.q} onChange={e => setFind({ ...find, q: e.target.value })} aria-label="Search free pictures" /><button className="mk-ghost">Search</button></form>
        {find.loading && <p>Searching Wikimedia Commons…</p>}{find.error && <p className="mk-warn">{find.error}</p>}
        <div className="mk-grid">{find.results.map(r => <button type="button" key={r.id} onClick={async () => { try { await lib.useFree(s.id, r); close(); } catch (e) { setFind(f => ({ ...f, error: e.message })); } }} title={`${r.credit.title} by ${r.credit.author}`}><img src={r.url} alt={r.credit.title} loading="lazy" /><span>{r.credit.words}</span></button>)}</div></div>}
      {credits[s.media] && <p className="mk-credit">{credits[s.media].words}</p>}
    </>],
    words: box && ['Text', <><textarea rows={3} value={box.text} placeholder="Type your words" aria-label="Text" onChange={e => patchBox(box.id, { text: e.target.value }, 'words')} /><p className="mk-fine">Drag it on the picture to place it.</p></>],
    boxlook: box && ['Text look', <>
      <div className="mk-chips ed-fonts" role="group" aria-label="Lettering">{Object.keys(FONTS).map(f => <button type="button" key={f} aria-pressed={box.font === f} className={box.font === f ? 'on' : ''} style={{ font: FONTS[f](17) }} onClick={() => patchBox(box.id, { font: f })}>{f}</button>)}</div>
      <div className="ed-papers" role="group" aria-label="Colours">{PAPERS.map(([c, bg]) => <button type="button" key={c + bg} aria-pressed={box.color === c && box.bg === bg} aria-label={bg ? `Words ${c} on ${bg}` : 'White words, no box'} className={box.color === c && box.bg === bg ? 'on' : ''} style={{ color: bg ? c : '#fff', background: bg || '#8a9096', textShadow: bg ? 'none' : '0 1px 4px #000' }} onClick={() => patchBox(box.id, { color: c, bg })}>Aa</button>)}</div>
      <Range label="Size" value={box.size} min={28} max={150} step={1} show={box.size} onSet={v => patchBox(box.id, { size: v }, 'size')} />
    </>],
    boxtime: box && ['When it shows', <>
      <Chips label="When it shows" all={[['all', 'Whole video'], ['part', 'Part of it']]} on={box.from === 0 && box.to === null ? 'all' : 'part'} set={v => patchBox(box.id, v === 'all' ? { from: 0, to: null } : { from: Math.min(box.from, secs - 0.5), to: Math.min(secs, Math.max(box.from + 1, player.current.time())) })} />
      <div className="mk-srow"><Num label="From" value={box.from} max={(box.to ?? secs) - 0.3} onSet={v => patchBox(box.id, { from: v })} /><Num label="To" value={Math.min(secs, box.to ?? secs)} min={box.from + 0.3} max={secs} onSet={v => patchBox(box.id, { to: v > secs - 0.05 ? null : v })} /></div>
    </>],
    voice: [voice ? 'Replace the voice' : 'Add a voice', <><p className="mk-fine">Then Studio can move your cuts and captions to where each line is said.</p><div className="mk-audio-actions"><button type="button" className="mk-ghost" onClick={() => voiceFile.current.click()}>Upload a file</button>{!lib.recording ? <button type="button" className="mk-ghost" onClick={lib.record}>Record now</button> : <button type="button" className="mk-primary" onClick={() => { lib.stopRecord(); setSel({ kind: 'voice' }); setTool('match'); }}>Stop recording</button>}</div></>],
    match: voice && ['Match cuts to the voice', lib.tapping ? <TapAlong voice={voice} texts={lib.spoken} onDone={taps => { lib.follow(taps); player.current.play(0); }} onClose={() => lib.setTapping(false)} /> : <>
      <p className="mk-fine">{!lib.spoken.length ? 'Write the lines the voice says under Script first.' : stale ? 'The cuts changed since they were matched.' : doc.matched ? 'Cuts and captions follow the voice. If a line lands early or late, tap along instead.' : `Moves the cuts and captions to where the voice says each of your ${lib.spoken.length} lines. It listens for the pauses, so it works in any language.`}</p>
      <div className="mk-audio-actions"><button type="button" className="mk-primary" disabled={!voice.heard || !lib.spoken.length} onClick={() => { if (lib.follow()) player.current.play(0); }}>{!voice.heard ? 'Listening…' : doc.matched ? 'Match again' : 'Match'}</button><button type="button" className="mk-link" disabled={!voice.heard || !lib.spoken.length} onClick={() => { player.current.pause(); lib.setTapping(true); }}>Tap along instead</button></div></>],
    voicevol: voice && ['Voice volume', <Range label="Volume" value={doc.voiceVolume} max={1.5} step={0.05} show={Math.round(doc.voiceVolume * 100) + '%'} onSet={v => set({ voiceVolume: v }, 'vv')} />],
    musicvol: music && ['Music volume', <><Range label="Volume" value={doc.musicVolume} step={0.01} show={Math.round(doc.musicVolume * 100) + '%'} onSet={v => set({ musicVolume: v }, 'mv')} />{voice && <p className="mk-fine">It dips by itself while the voice speaks.</p>}</>],
    musicfrom: music && ['Which part of the song', music.dur ? <><Range label="Starts at" value={doc.musicFrom} max={Math.max(0, music.dur - 1)} step={0.1} show={clock(doc.musicFrom)} onSet={v => set({ musicFrom: v }, 'mf')} /><button type="button" className="mk-link" onClick={() => player.current.play(0)}>Listen from the start</button></> : <p className="mk-fine">Reading the song…</p>],
    musicfade: music && ['Fade the music', <><Range label="Fade in" value={doc.musicIn} max={5} step={0.1} show={doc.musicIn.toFixed(1) + ' s'} onSet={v => set({ musicIn: v }, 'mi')} /><Range label="Fade out" value={doc.musicOut} max={5} step={0.1} show={doc.musicOut.toFixed(1) + ' s'} onSet={v => set({ musicOut: v }, 'mo')} /></>],
    style: ['Style', <>
      <div className="mk-field"><span>Captions</span><Chips label="Captions" all={CAPTIONS} on={doc.caption} set={v => { lib.chose(); set({ caption: v }); }} /></div>
      <div className="mk-field"><span>Colour grade</span><Chips label="Colour grade" all={Object.keys(LOOKS)} on={doc.look} set={v => { lib.chose(); set({ look: v }); }} /></div>
      <div className="mk-field"><span>Accent</span><div className="mk-swatches">{ACCENTS.map(c => <button type="button" key={c} aria-label={`Accent ${c}`} aria-pressed={c === doc.accent} className={c === doc.accent ? 'on' : ''} style={{ background: c }} onClick={() => set({ accent: c })} />)}</div></div>
    </>],
    shape: ['Shape', <Chips label="Shape" all={[['9:16', '9:16, reels'], ['1:1', '1:1, square'], ['16:9', '16:9, wide']]} on={doc.shape} set={v => set({ shape: v })} />]
  }[tool];

  const say = busy || note || (stale ? null : !sel && !tool ? (hasClips ? 'Tap a clip, a word or the mark between two clips.' : 'Tap any word or scene to change it.') : '');
  return (
    <div className="ed">
      <header className="ed-top">
        <a href="#/" className="mk-back" aria-label="Back to Studio">←</a>
        <button type="button" className="ed-ib" aria-label="Undo" disabled={!canUndo} onClick={undo}><Icon name="undo" /></button>
        <button type="button" className="ed-ib" aria-label="Redo" disabled={!canRedo} onClick={redo}><Icon name="redo" /></button>
        <span className="mk-local">Made on your device. Nothing is uploaded.</span>
        <button type="button" className="ed-make" disabled={!!busy} onClick={() => { player.current.pause(); onMake(); }}>Make my video</button>
      </header>
      <Stage plan={plan} media={media} audio={audio} api={player} autoPlay={fresh && !hasClips && !window.matchMedia('(prefers-reduced-motion: reduce)').matches} sel={sel} onSelect={select} onBox={patchBox} onPlaying={setPlaying}
        onTime={(t, on) => { tl.current?.to(t); if (clockRef.current) clockRef.current.textContent = `${clock(t)}.${Math.floor((t % 1) * 10)} / ${clock(secs)}.${Math.floor((secs % 1) * 10)}`; }} />
      <div className="ed-bar"><button type="button" className="ed-ib" aria-label={playing ? 'Pause' : 'Play'} onClick={() => player.current.toggle()}><Icon name={playing ? 'pause' : 'play'} /></button><span ref={clockRef} className="mk-clock" /><p role="status">{stale && !busy && !note ? <>The cuts changed after matching the voice. <button type="button" className="mk-link" onClick={() => { if (lib.follow()) player.current.play(0); }}>Match again</button></> : say}</p>
        <div className="ed-zoom" role="group" aria-label="Zoom the tracks"><button type="button" className="ed-ib" aria-label="Show more time" onClick={() => tl.current.zoom(1 / 1.5)}>−</button><button type="button" className="ed-ib" aria-label="Show less time" onClick={() => tl.current.zoom(1.5)}>+</button></div></div>
      <Timeline ref={tl} plan={plan} media={media} audio={audio} sel={sel} onSelect={select} onScene={patch} onBox={patchBox} player={player} strips={strips} />
      {panel ? <section className={'ed-sheet ' + tool} ref={sheet} aria-label={panel[0]}><header><h2>{panel[0]}</h2><button type="button" className="mk-ghost" onClick={close}>Done</button></header><div className="ed-body mk">{panel[1]}</div></section>
        : <nav className="ed-tools" aria-label="Tools">{sel && <button type="button" className="ed-out" aria-label="Back to all tools" onClick={() => setSel(null)}><Icon name="back" /></button>}<div>{bar.map(b => <button type="button" key={b.name} disabled={b.off} onClick={b.go}><Icon name={b.name} />{b.label}</button>)}</div></nav>}
      <input ref={file} type="file" accept="image/*,video/*,.mov,.mkv" hidden aria-label="Replace this clip" onChange={async e => { const f = e.target.files[0]; e.target.value = ''; if (f && s) { await lib.useFile(s.id, f); setTool(null); } }} />
      <input ref={voiceFile} type="file" accept="audio/*" hidden aria-label="Upload a voice" onChange={e => { const f = e.target.files[0]; e.target.value = ''; if (f) { lib.setAudio('voice', f); setSel({ kind: 'voice' }); setTool('match'); } }} />
      <input ref={musicFile} type="file" accept="audio/*" hidden aria-label="Upload music" onChange={e => { const f = e.target.files[0]; e.target.value = ''; if (f) { lib.setAudio('music', f); setSel({ kind: 'music' }); setTool(null); } }} />
    </div>
  );
}
