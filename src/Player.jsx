import { useEffect, useState } from 'react';
import screens from './screens/index.js';

// Plays one designed screen. Links inside a screen move to the next screen.
export default function Player({ name }) {
  const [mod, setMod] = useState(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    let live = true;
    setMod(null);
    const load = screens[name];
    if (!load) { setMod({ missing: true }); return; }
    load().then(m => { if (live) setMod(m.default); });
    return () => { live = false; };
  }, [name]);
  useEffect(() => {
    if (!mod || mod.missing) return;
    document.title = mod.title + ' · Studio prototype';
    if (mod.fill) { setScale(1); return; }
    const fit = () => setScale(Math.min(1, (window.innerWidth - 24) / mod.w, (window.innerHeight - 44 - 32) / mod.h));
    fit(); window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [mod]);

  function onClick(e) {
    const a = e.target.closest && e.target.closest('a[data-scroll]');
    if (!a) return;
    e.preventDefault();
    document.getElementById(a.getAttribute('data-scroll'))?.scrollIntoView({ behavior: 'smooth' });
  }

  if (!mod) return <p className="loading">Loading…</p>;
  if (mod.missing) return <p className="loading">That screen does not exist. <a href="#/">Back to Studio</a></p>;
  const C = mod.Component;
  return (
    <div className="player">
      <div className="playbar">
        <a href="#/">← Studio</a>
        <span className="playbar-title">{mod.title}</span>
        <span className="tag">Prototype · sample content</span>
        <a className="playbar-cta" href="#/make">Make a real reel</a>
      </div>
      <style>{mod.styles}</style>
      {mod.fill ? (
        <div onClick={onClick}><C key={name} /></div>
      ) : (
        <div className="stage">
          <div className="device" style={{ width: mod.w * scale, height: mod.h * scale }}>
            <div onClick={onClick} style={{ width: mod.w, height: mod.h, transform: `scale(${scale})`, transformOrigin: '0 0' }}><C key={name} /></div>
          </div>
        </div>
      )}
    </div>
  );
}
