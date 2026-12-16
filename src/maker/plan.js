// Turns a script into timed scenes, with or without AI, and finds free pictures.
import { motionFor, words } from './render.js';

export const SAMPLE = {
  title: 'Three habits of clear design',
  script: 'Most screens fail for one reason. They ask people to read before they can act. Start with the one thing a person came to do. Put it where the eye lands first. Then remove a step and test it again. Clear design is mostly careful subtraction.'
};

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
export const durFor = text => Math.round(clamp(words(text).length / 2.8 + 0.7, 1.8, 5.5) * 10) / 10;

function split(script) {
  const out = [];
  for (const s of script.replace(/\s+/g, ' ').split(/(?<=[.!?।])\s+/).map(x => x.trim()).filter(Boolean)) {
    if (words(s).length <= 14) { out.push(s); continue; }
    let cur = '';
    for (const part of s.split(/(?<=[,;:])\s+/)) {
      if (cur && words(cur + ' ' + part).length > 12) { out.push(cur); cur = part; } else cur = cur ? cur + ' ' + part : part;
    }
    if (cur) out.push(cur);
  }
  return out.slice(0, 14);
}

let uid = 0;
export const scene = (text, i, title = '') => ({ id: ++uid, text, title, dur: durFor(text), motion: motionFor(i), media: null });
export function planFromScript(title, script) {
  return split(script).map((t, i) => scene(t, i, i === 0 ? title.trim() : ''));
}

// Optional: the visitor's own Anthropic key. Sent straight from this browser to api.anthropic.com and kept only in memory.
export async function planWithAI(key, model, title, script) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
    body: JSON.stringify({
      model, max_tokens: 1200,
      system: 'You plan short vertical videos. Reply with JSON only: {"scenes":[{"text":"caption line, at most 12 words","title":"optional on-screen heading, at most 5 words, usually empty","search":"2-3 word photo search"}]}. 4 to 10 scenes. Keep the writer\'s meaning and voice. Open with a hook.',
      messages: [{ role: 'user', content: `Title: ${title}\n\nScript or idea:\n${script}` }]
    })
  });
  if (!res.ok) {
    const why = { 401: 'That key was not accepted.', 404: 'That model name was not found.', 429: 'The key has hit its limit. Try again shortly.' }[res.status];
    throw new Error(why || `The AI service answered with an error (${res.status}).`);
  }
  const body = await res.json();
  const text = (body.content || []).map(c => c.text || '').join('');
  const json = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  if (!Array.isArray(json.scenes) || !json.scenes.length) throw new Error('The AI reply had no scenes.');
  return json.scenes.slice(0, 14).map((s, i) => ({ ...scene(String(s.text || '').slice(0, 160), i, String(s.title || '').slice(0, 60)), search: String(s.search || '').slice(0, 60) }));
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
  const body = plan.scenes.map(s => s.text).join(' ');
  const tags = [...new Set(words((plan.title || '') + ' ' + body).map(w => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')).filter(w => w.length > 5))].slice(0, 5).map(w => '#' + w).join(' ');
  return `${plan.title || plan.scenes[0]?.text || ''}\n\n${body}\n\n${plan.handle ? 'Follow @' + plan.handle.replace(/^@/, '') + ' for more.\n\n' : ''}${tags}\n`;
}
