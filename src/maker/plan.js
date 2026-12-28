// Turns a script into timed scenes, with or without AI, and finds free pictures.
import { motionFor, words } from './render.js';
import { MAX_SCENES } from './timeline.js';

export const SAMPLE = {
  title: 'Three habits of clear design',
  script: 'Most screens fail for one reason. They ask people to read before they can act. Start with the one thing a person came to do. Put it where the eye lands first. Then remove a step and test it again. Clear design is mostly careful subtraction.'
};

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
export const durFor = text => Math.round(clamp(words(text).length / 2.8 + 0.7, 1.8, 5.5) * 10) / 10;

function split(script) {
  const out = [];
  // a new line starts a new scene, and so does the end of a sentence
  for (const s of script.split(/\n+|(?<=[.!?।])\s+/).map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean)) {
    if (words(s).length <= 14) { out.push(s); continue; }
    let cur = '';
    for (const part of s.split(/(?<=[,;:])\s+/)) {
      if (cur && words(cur + ' ' + part).length > 12) { out.push(cur); cur = part; } else cur = cur ? cur + ' ' + part : part;
    }
    if (cur) out.push(cur);
  }
  return out.slice(0, MAX_SCENES);
}

let uid = 0;
export const scene = (text, i, title = '') => ({ id: ++uid, text, title, dur: durFor(text), motion: motionFor(i), media: null, via: i ? 'Fade' : null, viaSecs: 0.4 });
export function planFromScript(title, script) {
  return split(script).map((t, i) => scene(t, i, i === 0 ? title.trim() : ''));
}

// AI generation uses Studio's server-side proxy. Provider secrets never reach the browser.
export async function planWithAI({ title, script, format, tone, language, duration }) {
  const endpoint = import.meta.env.VITE_SCRIPT_API_URL || window.STUDIO_AI_API_URL || '';
  if (!endpoint) throw new Error('AI generation is not connected yet. The Studio AI Worker must be deployed and its URL configured. You can still plan without AI.');
  const base = endpoint.endsWith('/') ? endpoint.slice(0, -1) : endpoint;
  const res = await fetch(base + '/api/script-plan', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ title, script, format, tone, language, duration })
  });
  let body = {};
  try { body = await res.json(); } catch { /* handled below */ }
  if (!res.ok) throw new Error(body.error || (res.status === 429 ? 'AI is busy. Try again shortly.' : 'The AI service could not complete this request.'));
  if (!Array.isArray(body.scenes) || !body.scenes.length) throw new Error('The AI reply had no scenes.');
  return body.scenes.slice(0, 14).map((s, i) => ({ ...scene(String(s.text || '').slice(0, 180), i, String(s.title || '').slice(0, 60)), search: String(s.search || '').slice(0, 80) }));
}

const plain = html => { const d = new DOMParser().parseFromString(String(html || ''), 'text/html'); d.querySelectorAll('script,style').forEach(n => n.remove()); return (d.body.textContent || '').replace(/\s+/g, ' ').trim(); };
function licence(short) {
  const s = (short || '').toLowerCase();
  if (s.includes('cc0') || s.includes('public domain') || s === 'pd') return { ok: true, words: 'Free to use, no credit needed' };
  if (/^cc[ -]by[ -]sa/.test(s)) return { ok: true, words: 'Free to use with credit, share changes alike' };
  if (/^cc[ -]by(?![ -]n)/.test(s)) return { ok: true, words: 'Free to use with credit' };
  return { ok: false };
}

// Searches Wikimedia Commons and keeps only pictures whose licence allows reuse.
export async function searchFree(query) {
  const u = new URL('https://commons.wikimedia.org/w/api.php');
  const q = { action: 'query', format: 'json', origin: '*', generator: 'search', gsrsearch: `${query} filetype:bitmap`, gsrnamespace: '6', gsrlimit: '24', prop: 'imageinfo', iiprop: 'url|extmetadata|mime|size', iiurlwidth: '1280' };
  Object.entries(q).forEach(([k, v]) => u.searchParams.set(k, v));
  const res = await fetch(u);
  if (!res.ok) throw new Error('Wikimedia Commons did not answer. Try again.');
  const pages = Object.values((await res.json()).query?.pages || {});
  return pages.sort((a, b) => a.index - b.index).map(p => {
    const ii = p.imageinfo?.[0]; if (!ii || !/^image\/(jpeg|png|webp)$/.test(ii.mime) || ii.width < 800) return null;
    const m = ii.extmetadata || {}, lic = licence(m.LicenseShortName?.value);
    if (!lic.ok || !/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(ii.thumburl || '')) return null;
    return { id: 'c' + p.pageid, url: ii.thumburl, credit: { title: p.title.replace(/^File:/, ''), author: plain(m.Artist?.value).slice(0, 120) || 'Unknown author', licence: m.LicenseShortName.value, words: lic.words, page: ii.descriptionurl } };
  }).filter(Boolean).slice(0, 12);
}

export function loadImage(src, cross) {
  return new Promise((resolve, reject) => {
    const img = new Image(); if (cross) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img); img.onerror = () => reject(new Error('That picture could not be loaded.')); img.src = src;
  });
}

export function creditsText(plan, credits) {
  const seen = new Set(), lines = [];
  plan.scenes.forEach((s, i) => {
    const c = credits[s.media]; if (!c || seen.has(s.media)) return; seen.add(s.media);
    lines.push(`Scene ${i + 1}: "${c.title}" by ${c.author}. Licence: ${c.licence} (${c.words}). Source: ${c.page}`);
  });
  return lines.length ? `Picture credits\n\n${lines.join('\n')}\n\nPictures from Wikimedia Commons. Cropped, colour-adjusted and captioned for this video.\n` : 'No third-party pictures were used in this video.\n';
}

export function postText(plan) {
  const body = plan.scenes.map(s => s.text.trim()).filter(Boolean).join(' ');
  const tags = [...new Set(words((plan.title || '') + ' ' + body).map(w => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')).filter(w => w.length > 5))].slice(0, 5).map(w => '#' + w).join(' ');
  return `${plan.title || plan.scenes[0]?.text || ''}\n\n${body}\n\n${plan.handle ? 'Follow @' + plan.handle.replace(/^@/, '') + ' for more.\n\n' : ''}${tags}\n`;
}
