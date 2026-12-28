import { useCallback, useRef, useState } from 'react';

// The whole project as one value, with undo. Edits that share a `key` and follow each other
// quickly, like one drag or one burst of typing, undo together.
export function useDoc(first) {
  const [h, setH] = useState({ past: [], now: first, next: [] });
  const last = useRef({ key: '', at: 0 });
  const set = useCallback((change, key = '') => {
    const at = Date.now(), join = !!key && last.current.key === key && at - last.current.at < 900;
    last.current = { key, at };
    setH(h => {
      const now = { ...h.now, ...(typeof change === 'function' ? change(h.now) : change) };
      // an empty project is not worth going back to
      return { past: join || !h.now.scenes.length ? h.past : [...h.past.slice(-79), h.now], now, next: [] };
    });
  }, []);
  const undo = useCallback(() => { last.current.key = ''; setH(h => (h.past.length ? { past: h.past.slice(0, -1), now: h.past[h.past.length - 1], next: [h.now, ...h.next] } : h)); }, []);
  const redo = useCallback(() => { last.current.key = ''; setH(h => (h.next.length ? { past: [...h.past, h.now], now: h.next[0], next: h.next.slice(1) } : h)); }, []);
  return { doc: h.now, set, undo, redo, canUndo: !!h.past.length, canRedo: !!h.next.length };
}
