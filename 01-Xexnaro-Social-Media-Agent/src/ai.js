// Style + background picture from Google Colab (Stable Diffusion XL), made in real time for every poster.
// AI_URL = the https://xxxx.trycloudflare.com link printed by colab/Xexnaro_Colab_Server.ipynb.  AI_TOKEN (optional) must match the notebook.
// The Colab server owns the style prompts (STYLES in xexnaro_colab_server.py); we also send a full prompt so any simple Colab server works.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const CACHE = path.join(__dirname, '..', 'cache'), BGS = path.join(__dirname, '..', 'assets', 'backgrounds');
const NEGATIVE = 'text, letters, words, numbers, watermark, logo, signature, people faces, deformed, blurry, low quality, oversaturated, cluttered';
const COMPOSE = { center: 'main subject large and centred slightly above the middle of the frame, calm empty space at the very top and at the bottom for text', right: 'main subject on the right side of the frame, large calm empty space on the left for text' };

const listBgs = () => { try { return fs.readdirSync(BGS).filter(f => /\.(jpe?g|png|webp)$/i.test(f)); } catch { return []; } };
function fullPrompt(topic, style, compose) {
  return `${topic.subject}, ${style.prompt}, ${COMPOSE[compose] || COMPOSE.center}, portrait 4:5 poster background, no text, no letters, no logos, no watermark, high quality`;
}
async function colabBackground(topic, style, { compose = 'center', seed } = {}) {
  const base = (process.env.AI_URL || '').replace(/\/+$/, ''); if (!base) return null;
  seed = seed !== undefined ? Number(seed) : Math.floor(Math.random() * 1e9);
  const prompt = fullPrompt(topic, style, compose), name = 'bg-' + crypto.createHash('md5').update(`${prompt}|${seed}`).digest('hex') + '.jpg', file = path.join(CACHE, name);
  if (fs.existsSync(file)) return `/cache/${name}`;
  try {
    const r = await fetch(`${base}/generate`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(process.env.AI_TOKEN ? { 'X-Token': process.env.AI_TOKEN } : {}) },
      body: JSON.stringify({ style: style.id, subject: topic.subject, compose, prompt, negative_prompt: NEGATIVE, width: 1024, height: 1280, seed }), signal: AbortSignal.timeout(Number(process.env.AI_TIMEOUT || 180) * 1000)
    });
    if (!r.ok) throw new Error(`HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
    fs.mkdirSync(CACHE, { recursive: true }); fs.writeFileSync(file, Buffer.from(await r.arrayBuffer())); pruneCache(); return `/cache/${name}`;
  } catch (e) { console.warn(`[Colab] ${e.message} -> using own pictures / built-in style background`); return null; }
}
// 1) bg=scene -> built-in style background   2) own picture named like the topic   3) Colab   4) any own picture   5) built-in style background
async function ensureBackground(topic, style, { mode = 'auto', compose, seed } = {}) {
  if (mode === 'scene') return null;
  const own = listBgs(), exact = own.find(f => f.replace(/\.[^.]+$/, '') === topic.id);
  if (exact && mode !== 'colab') return `/backgrounds/${exact}`;
  if (mode === 'colab' || process.env.AI_URL) { const c = await colabBackground(topic, style, { compose, seed }); if (c || mode === 'colab') return c; }
  if (own.length) return `/backgrounds/${own[Math.floor(Math.random() * own.length)]}`;
  return null;
}
function pruneCache(keep = 150) { try { const fl = fs.readdirSync(CACHE).filter(f => /^bg-.*\.jpg$/.test(f)).map(f => [f, fs.statSync(path.join(CACHE, f)).mtimeMs]).sort((a, b) => b[1] - a[1]); fl.slice(keep).forEach(([f]) => fs.unlinkSync(path.join(CACHE, f))); } catch {} }
async function colabHealth() { const base = (process.env.AI_URL || '').replace(/\/+$/, ''); if (!base) return { ok: false, reason: 'AI_URL not set' }; try { const r = await fetch(`${base}/health`, { signal: AbortSignal.timeout(8000) }); return { ok: r.ok, ...(await r.json().catch(() => ({}))) }; } catch (e) { return { ok: false, reason: e.message }; } }
module.exports = { ensureBackground, colabBackground, colabHealth, fullPrompt };
