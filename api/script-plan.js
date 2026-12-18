// Vercel serverless function for Studio's AI script generation.
// Add GROQ_API_KEY as a Vercel environment variable. Never expose it to the browser.
const hits = new Map();

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  // Same-origin browser requests only. This is not a substitute for authentication,
  // but prevents other websites from casually using the public endpoint.
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (origin) {
    try {
      if (new URL(origin).host !== host) return res.status(403).json({ error: 'Origin not allowed.' });
    } catch {
      return res.status(403).json({ error: 'Origin not allowed.' });
    }
  }

  if (!process.env.GROQ_API_KEY) {
    return res.status(503).json({ error: 'AI generation is not configured yet.' });
  }

  const ip = String(req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim();
  const bucket = Math.floor(Date.now() / 60000);
  const key = ip + ':' + bucket;
  const count = hits.get(key) || 0;
  if (count >= 5) return res.status(429).json({ error: 'You have reached the short-term generation limit. Try again in a minute.' });
  hits.set(key, count + 1);
  if (hits.size > 5000) {
    for (const entry of hits.keys()) if (!entry.endsWith(':' + bucket)) hits.delete(entry);
  }

  const input = req.body && typeof req.body === 'object' ? req.body : {};
  const title = String(input.title || '').slice(0, 100);
  const brief = String(input.script || '').slice(0, 5000);
  const format = String(input.format || 'Instagram Reel').slice(0, 80);
  const tone = String(input.tone || 'Clear and engaging').slice(0, 80);
  const language = String(input.language || 'English').slice(0, 60);
  const duration = Math.max(15, Math.min(180, Number(input.duration) || 30));
  if (!brief.trim()) return res.status(400).json({ error: 'Add a topic or brief first.' });

  const system = `You are a professional short-form video scriptwriter. Create a ${format} script in ${language}, with a ${tone} tone, designed for about ${duration} seconds. Return valid JSON only: {"scenes":[{"text":"spoken/on-screen line, max 22 words","title":"optional short heading","search":"2-4 visual search words"}]}. Write 4-14 scenes. Begin with a compelling hook, build one clear idea, and end with a memorable payoff or call to action. Avoid fabricated facts, clichés, filler, and repeated ideas. Preserve the user's intent. Make each scene visually distinct.`;

  try {
    const upstream = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + process.env.GROQ_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        temperature: 0.75,
        max_tokens: 2200,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: 'Title: ' + title + '\\nBrief or source material:\\n' + brief }
        ]
      })
    });

    if (!upstream.ok) {
      return res.status(upstream.status === 429 ? 429 : 502).json({
        error: upstream.status === 429
          ? 'The AI provider is busy or its free quota is exhausted. Try again later.'
          : 'The AI provider could not complete this request.'
      });
    }

    const data = await upstream.json();
    let parsed;
    try {
      parsed = JSON.parse(data.choices?.[0]?.message?.content || '{}');
    } catch {
      return res.status(502).json({ error: 'The AI returned an unreadable script. Please try again.' });
    }
    if (!Array.isArray(parsed.scenes) || parsed.scenes.length < 1) {
      return res.status(502).json({ error: 'The AI did not return any scenes.' });
    }
    return res.status(200).json({ scenes: parsed.scenes.slice(0, 14) });
  } catch {
    return res.status(502).json({ error: 'The AI service could not be reached. Please try again.' });
  }
}
