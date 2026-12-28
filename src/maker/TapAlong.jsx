import { useEffect, useRef, useState } from 'react';

// Plays the voice; one tap as each line begins. For music under the voice, or when the pauses mislead.
export default function TapAlong({ voice, texts, onDone, onClose }) {
  const audio = useRef(null), taps = useRef([]);
  const [k, setK] = useState(-1); // -1: not started
  const tap = () => {
    if (k < 0) { taps.current = []; audio.current.currentTime = 0; audio.current.play(); setK(0); return; }
    // people tap a little after they hear a line begin
    taps.current.push(Math.max(0, audio.current.currentTime - 0.15));
    if (taps.current.length === texts.length) { audio.current.pause(); onDone(taps.current); } else setK(k + 1);
  };
  useEffect(() => () => audio.current?.pause(), []);
  return (
    <div className="mk-tap" role="group" aria-label="Tap along with the voice">
      <audio ref={audio} src={voice.url} onEnded={() => { if (taps.current.length < texts.length) setK(-1); }} />
      <p className="mk-fine">{k < 0 ? 'Press start, then tap the moment each line begins.' : `Line ${k + 1} of ${texts.length}. Tap when you hear:`}</p>
      {k >= 0 && <p className="mk-tapline">{texts[k]}</p>}
      <div className="mk-audio-actions"><button autoFocus className="mk-primary" onClick={tap}>{k < 0 ? 'Start' : 'Tap'}</button><button className="mk-link" onClick={onClose}>Cancel</button></div>
    </div>
  );
}
