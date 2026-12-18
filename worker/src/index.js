// Cloudflare Worker: deploy separately and set GROQ_API_KEY as a Worker secret.
const hits = new Map();
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json'
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (new URL(request.url).pathname !== '/api/script-plan') return json({ error: 'Not found' }, 404);
    if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
    if (!env.GROQ_API_KEY) return json({ error: 'AI generation is not configured yet.' }, 503);
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const bucket = Math.floor(Date.now() / 60000);
    const key = ip + ':' + bucket;
    const count = hits.get(key) || 0;
    if (count >= 5) return json({ error: 'You have reached the short-term generation limit. Try again in a minute.' }, 429);
    hits.set(key, count + 1);
    if (hits.size > 5000) for (const entry of hits.keys()) if (!entry.endsWith(':' + bucket)) hits.delete(entry);
    let input;
    try { input = await request.json(); } catch { return json({ error: 'Invalid request.' }, 400); }
    const title = String(input.title || '').slice(0, 100);
    const brief = String(input.script || '').slice(0, 5000);
    const format = String(input.format || 'Instagram Reel').slice(0, 80);
    const tone = String(input.tone || 'Clear and engaging').slice(0, 80);
    const language = String(input.language || 'English').slice(0, 60);
    const duration = Math.max(15, Math.min(180, Number(input.duration) || 30));
    if (!brief.trim()) return json({ error: 'Add a topic or brief first.' }, 400);
    const system = `You are a professional short-form video scriptwriter. Create a ${format} script in ${language}, with a ${tone} tone, designed for about ${duration} seconds. Return valid JSON only: {"scenes":[{"text":"spoken/on-screen line, max 22 words","title":"optional short heading","search":"2-4 visual search words"}]}. Write 4-14 scenes. Begin with a compelling hook, build one clear idea, and end with a memorable payoff or call to action. Avoid fabricated facts, clichés, filler, and repeated ideas. Preserve the user's intent. Make each scene visually distinct.`;
    const upstream = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + env.GROQ_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'llama-3.3-70b-versatile', temperature: 0.75, max_tokens: 2200, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: system }, { role: 'user', content: 'Title: ' + title + '\\nBrief or source material:\\n' + brief }] })
    });
    if (!upstream.ok) {
      const detail = await upstream.text();
      return json({ error: upstream.status === 429 ? 'The AI provider is busy or its free quota is exhausted. Try again later.' : 'The AI provider could not complete this request.', detail: detail.slice(0, 300) }, upstream.status === 429 ? 429 : 502);
    }
    const data = await upstream.json();
    let parsed;
    try { parsed = JSON.parse(data.choices?.[0]?.message?.content || '{}'); } catch { return json({ error: 'The AI returned an unreadable script. Please try again.' }, 502); }
    if (!Array.isArray(parsed.scenes) || parsed.scenes.length < 1) return json({ error: 'The AI did not return any scenes.' }, 502);
    return json({ scenes: parsed.scenes.slice(0, 14) });
  }
};
