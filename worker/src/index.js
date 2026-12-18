// Cloudflare Worker: deploy separately and set GROQ_API_KEY as a Worker secret.
const hits = new Map();
const ALLOWED_ORIGINS = new Set([
  'https://heysuryansh.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173'
]);
const headersFor = origin => ({
  ...(ALLOWED_ORIGINS.has(origin) ? { 'Access-Control-Allow-Origin': origin } : {}),
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Vary': 'Origin',
  'Content-Type': 'application/json'
});
const json = (body, status = 200, origin = '') =>
  new Response(JSON.stringify(body), { status, headers: headersFor(origin) });

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    if (origin && !ALLOWED_ORIGINS.has(origin)) return json({ error: 'Origin not allowed.' }, 403);
    if (request.method === 'OPTIONS') {
      if (!origin || !ALLOWED_ORIGINS.has(origin)) return new Response(null, { status: 403 });
      return new Response(null, { headers: headersFor(origin) });
    }
    if (new URL(request.url).pathname !== '/api/script-plan') return json({ error: 'Not found' }, 404, origin);
    if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, origin);
    if (!env.GROQ_API_KEY) return json({ error: 'AI generation is not configured yet.' }, 503, origin);
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const bucket = Math.floor(Date.now() / 60000);
    const key = ip + ':' + bucket;
    const count = hits.get(key) || 0;
    if (count >= 5) return json({ error: 'You have reached the short-term generation limit. Try again in a minute.' }, 429, origin);
    hits.set(key, count + 1);
    if (hits.size > 5000) for (const entry of hits.keys()) if (!entry.endsWith(':' + bucket)) hits.delete(entry);
    const contentLength = Number(request.headers.get('Content-Length') || 0);
    if (contentLength > 12000) return json({ error: 'Request is too large.' }, 413, origin);
    let input;
    try { input = await request.json(); } catch { return json({ error: 'Invalid request.' }, 400, origin); }
    const title = String(input.title || '').slice(0, 100);
    const brief = String(input.script || '').slice(0, 5000);
    const format = String(input.format || 'Instagram Reel').slice(0, 80);
    const tone = String(input.tone || 'Clear and engaging').slice(0, 80);
    const language = String(input.language || 'English').slice(0, 60);
    const duration = Math.max(15, Math.min(180, Number(input.duration) || 30));
    if (!brief.trim()) return json({ error: 'Add a topic or brief first.' }, 400, origin);
    const system = `You are a professional short-form video scriptwriter. Create a ${format} script in ${language}, with a ${tone} tone, designed for about ${duration} seconds. Return valid JSON only: {"scenes":[{"text":"spoken/on-screen line, max 22 words","title":"optional short heading","search":"2-4 visual search words"}]}. Write 4-14 scenes. Begin with a compelling hook, build one clear idea, and end with a memorable payoff or call to action. Avoid fabricated facts, clichés, filler, and repeated ideas. Preserve the user's intent. Make each scene visually distinct.`;
    const upstream = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + env.GROQ_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'llama-3.3-70b-versatile', temperature: 0.75, max_tokens: 2200, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: system }, { role: 'user', content: 'Title: ' + title + '\\nBrief or source material:\\n' + brief }] })
    });
    if (!upstream.ok) {
      return json({ error: upstream.status === 429 ? 'The AI provider is busy or its free quota is exhausted. Try again later.' : 'The AI provider could not complete this request.' }, upstream.status === 429 ? 429 : 502, origin);
    }
    const data = await upstream.json();
    let parsed;
    try { parsed = JSON.parse(data.choices?.[0]?.message?.content || '{}'); } catch { return json({ error: 'The AI returned an unreadable script. Please try again.' }, 502, origin); }
    if (!Array.isArray(parsed.scenes) || parsed.scenes.length < 1) return json({ error: 'The AI did not return any scenes.' }, 502, origin);
    return json({ scenes: parsed.scenes.slice(0, 14) }, 200, origin);
  }
};
