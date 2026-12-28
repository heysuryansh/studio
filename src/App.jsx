import { useEffect, useState, lazy, Suspense } from 'react';
import Home from './Home.jsx';
import Player from './Player.jsx';

const Maker = lazy(() => import('./maker/Maker.jsx'));
const Recorder = lazy(() => import('./record/Recorder.jsx'));
const route = () => (location.hash.startsWith('#/') ? location.hash.slice(2) : '');

export default function App() {
  const [path, setPath] = useState(route);
  useEffect(() => {
    const on = () => { setPath(route()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  if (path.startsWith('play/')) return <Player name={path.slice(5)} />;
  if (path.split('?')[0] === 'make') return <Suspense fallback={<p className="loading">Loading the reel maker…</p>}><Maker /></Suspense>;
  if (path === 'record') return <Suspense fallback={<p className="loading">Loading the recorder…</p>}><Recorder /></Suspense>;
  return <Home />;
}
