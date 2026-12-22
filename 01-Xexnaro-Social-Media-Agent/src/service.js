require('./env');
const express = require('express'), path = require('path'), fs = require('fs'), archiver = require('archiver');
const puppeteer = require('puppeteer');
const { compose, STYLES, FONTS, LAYOUTS } = require('./poster');
const { PALETTES } = require('./styles');
const { ensureBackground, colabHealth } = require('./ai');
const site = require('./site');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'output'), STATE = path.join(ROOT, 'data', 'state.json');
const RENDER_LAYOUTS = LAYOUTS.filter(layout => layout.id !== 'random');
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const rnd = a => a[Math.floor(Math.random() * a.length)];
let browser, baseUrl, queue = Promise.resolve();

async function getBrowser() {
  if (!browser || !(browser.connected ?? browser.isConnected?.())) browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox', '--font-render-hinting=none'], executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined });
  return browser;
}
const styleOf = id => STYLES.find(s => s.id === id) || STYLES.find(s => s.id === process.env.STYLE) || STYLES[0];

// one render at a time keeps memory low and the output stable
// spec = { topic:{...}, style, font, layout, bg:'auto|scene|colab', seed }
function generate(spec, { scale, jpeg } = {}) {
  const job = queue.then(async () => {
    const sc = 1, st = styleOf(spec.style), layout = spec.layout || (spec.topic.compose === 'right' ? 'left' : 'top');
    spec = { ...spec, style: st.id, layout };
    if (!spec.bgUrl) spec = { ...spec, bgUrl: (await ensureBackground(spec.topic, st, { mode: spec.bg || 'auto', compose: layout === 'left' || (layout === 'classic' && spec.topic.compose === 'right') ? 'right' : 'center', seed: spec.seed })) || undefined };
    const page = await (await getBrowser()).newPage();
    try {
      await page.setViewport({ width: 1080, height: 1350, deviceScaleFactor: sc });
      await page.goto(`${baseUrl}/render?spec=${b64(spec)}`, { waitUntil: 'networkidle0', timeout: 60000 });
      await page.waitForFunction('window.__ready===true', { timeout: 40000 });
      const clip = { x: 0, y: 0, width: 1080, height: 1350 };
      const img = jpeg ? await page.screenshot({ type: 'jpeg', quality: 92, clip }) : await page.screenshot({ type: 'png', clip });
      return img;
    } finally { await page.close(); }
  });
  queue = job.catch(() => {}); return job;
}

// ---- topic selection ----
const STOP = new Set('the and for with your you our from that this are into about more get how what why can will all any one new use using make makes just not has have its their they them than then also very but out per via'.split(' '));
const words = x => String(x || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(w => w.length > 2 && !STOP.has(w));
function matchTopic(topics, text) {
  const q = new Set(words(text)); if (!q.size) return -1; let best = -1, bs = 0;
  topics.forEach((t, i) => { const head = new Set([...words(t.id.replace(/-/g, ' ')), ...words(t.category), ...words(t.tag)]), kw = new Set(words(t.keywords)), body = new Set([...words(t.sub), ...words(t.bullets.join(' ')), ...words(t.headline.join(' '))]); let sc = 0; for (const w of q) { if (head.has(w)) sc += 3; else if (kw.has(w)) sc += 2; else if (body.has(w)) sc += 1; } if (sc > bs) { bs = sc; best = i; } });
  return bs >= 3 ? best : -1;
}
function nextIndex(mode, n) {
  if (mode === 'random') return Math.floor(Math.random() * n);
  let st = {}; try { st = JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch {}
  const i = (st.next || 0) % n; fs.writeFileSync(STATE, JSON.stringify({ next: (i + 1) % n })); return i;
}
const captionFor = t => t.caption ? `${t.caption.replace('{PHONE}', process.env.PHONE || '+91 9790652005')}\n\n${t.hashtags}` : `${t.tag || t.category} - ${t.sub || ''}\nCall or WhatsApp ${process.env.PHONE || '+91 9790652005'} | xexnaro.in\n\n${t.hashtags || '#Xexnaro #DigitalMarketing #Coimbatore'}`;
// returns { topic, index, total, live }
async function pickTopic(q) {
  if (q.url) { const t = await site.readPage(q.url); return { topic: t, index: 1, total: 1, live: true }; }
  const { topics, live } = await site.getTopics({ fresh: q.fresh === '1' });
  let i = q.topic ? topics.findIndex(t => t.id === q.topic) : (q.match ? matchTopic(topics, q.match) : -1);
  if (q.topic && i < 0) return null;
  if (i < 0) i = nextIndex(q.mode, topics.length);
  return { topic: topics[i], index: i + 1, total: topics.length, live };
}
// design: a new style / palette / font / layout every call (shuffle=0 keeps the defaults)
function designFor(q, topic) {
  const sh = q.shuffle !== '0';
  const requestedLayout = q.layout === 'random' ? rnd(RENDER_LAYOUTS).id : q.layout;
  return { style: q.style || (sh ? rnd(STYLES).id : undefined), palette: q.palette || (sh ? rnd(PALETTES).id : undefined), font: q.font || (sh ? rnd(FONTS).id : undefined), layout: requestedLayout || (sh ? rnd(RENDER_LAYOUTS).id : undefined), bg: q.bg || undefined, seed: Math.floor(Math.random() * 1e9) };
}

function start(port = process.env.PORT || 3002) {
  const app = express(); app.use(express.json());
  app.use(express.static(path.join(ROOT, 'public')));
  app.use('/assets', express.static(path.join(ROOT, 'assets'))); app.use('/cache', express.static(path.join(ROOT, 'cache'))); app.use('/backgrounds', express.static(path.join(ROOT, 'assets', 'backgrounds')));
  app.get('/render', (req, res) => { try { res.type('html').send(compose(JSON.parse(Buffer.from(req.query.spec, 'base64url').toString()))); } catch (e) { res.status(400).send(String(e)); } });
  app.get('/api/topics', async (req, res) => { const { topics, live } = await site.getTopics(); res.json({ live, topics: topics.map(({ id, category, tag, headline }) => ({ id, category, tag, headline })), styles: STYLES.map(({ id, name, mode }) => ({ id, name, mode })), palettes: PALETTES.map(({ id, name, mode, a, b, deep }) => ({ id, name, mode, a, b, deep })), fonts: FONTS.map(({ id, name }) => ({ id, name })), layouts: LAYOUTS, colab: !!process.env.AI_URL, site: site.SITE() }); });
  app.get('/api/colab/health', async (req, res) => res.json(await colabHealth()));
  app.get('/api/site', async (req, res) => { const r = await site.getTopics({ fresh: req.query.fresh === '1' }); res.json({ readFromWebsite: r.live, servicesRefreshed: r.services, topics: r.topics }); });
  app.get('/api/image', async (req, res) => {
    try {
      const p = await pickTopic({ topic: req.query.topic || 'seo-services', url: req.query.url, fresh: req.query.fresh }); if (!p) return res.status(404).send('unknown topic');
      const d = designFor(req.query, p.topic);
      const png = await generate({ topic: p.topic, ...d }, { scale: req.query.scale }); res.type('png'); if (req.query.download) res.attachment(`xexnaro-${p.topic.id}.png`); res.send(png);
    } catch (e) { console.error(e); res.status(500).send(String(e)); }
  });
  // custom poster from the form
  app.post('/api/image', async (req, res) => {
    try {
      const b = req.body, topic = { id: 'custom', category: b.category || 'Xexnaro', tag: b.tag || 'Digital Marketing Agency in Coimbatore', headline: String(b.headline || 'Your headline\n*goes here.*').split('\n').filter(Boolean), sub: b.sub || '', bullets: String(b.bullets || '').split('\n').filter(Boolean).slice(0, 6), cta: b.cta || 'Get Free SEO Audit', subject: b.subject || 'abstract digital marketing growth concept with glowing charts and connected icons, no text', compose: 'center' };
      res.type('png').send(await generate({ topic, ...designFor(b, topic) }, { scale: b.scale }));
    } catch (e) { console.error(e); res.status(500).send(String(e)); }
  });
  // Every call makes a NEW poster (next service + new style/font/layout + new Colab background). Use it from n8n.
  //   /api/next?ext=jpg&scale=1   | &format=json (caption + hashtags + base64) | &match=<text> | &topic=<id> | &url=<page> | &mode=random | &style=neon-tech | &shuffle=0 | &bg=scene
  app.all('/api/next', async (req, res) => {
    try {
      const q = { ...req.query, ...(req.body || {}) }, p = await pickTopic(q);
      if (!p) return res.status(404).json({ error: `unknown topic "${q.topic}"` });
      const d = designFor(q, p.topic), jpg = /^jpe?g$/i.test(q.ext || ''), ext = jpg ? 'jpg' : 'png';
      const img = await generate({ topic: p.topic, ...d }, { scale: q.scale, jpeg: jpg });
      const filename = `${String(p.index).padStart(2, '0')}-${p.topic.id}-${Date.now()}.${ext}`;
      fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, filename), img);
      if (q.format === 'json') return res.json({ index: p.index, total: p.total, topic: p.topic.id, category: p.topic.category, tag: p.topic.tag, readFromWebsite: p.live, design: { style: d.style, font: d.font, layout: d.layout }, caption: captionFor(p.topic), filename, imageBase64: img.toString('base64') });
      res.set({ 'X-Topic': p.topic.id, 'X-Index': String(p.index), 'Content-Disposition': `inline; filename="${filename}"` }); res.type(ext).send(img);
    } catch (e) { console.error(e); res.status(500).json({ error: String(e) }); }
  });
  app.all('/api/next/reset', (req, res) => { fs.writeFileSync(STATE, JSON.stringify({ next: 0 })); res.json({ ok: true, next: 1 }); });
  app.get('/api/zip', async (req, res) => {
    try {
      const { topics } = await site.getTopics(); res.attachment('Xexnaro-Posters.zip'); const z = archiver('zip', { zlib: { level: 6 } }); z.pipe(res);
      let md = '# Xexnaro posts\n'; let csv = 'no,topic,caption\n';
      for (const [i, t] of topics.entries()) {
        const png = await generate({ topic: t, ...designFor({ ...req.query }, t) }, { scale: req.query.scale }), n = String(i + 1).padStart(2, '0');
        z.append(png, { name: `${n}-${t.id}.png` }); md += `\n## ${n}. ${t.category}\n${captionFor(t)}\n`; csv += `${n},"${t.category}","${captionFor(t).replace(/"/g, '""').replace(/\n/g, ' ')}"\n`;
      }
      z.append(md, { name: 'captions.md' }); z.append(csv, { name: 'captions.csv' }); await z.finalize();
    } catch (e) { console.error(e); res.end(); }
  });
  return new Promise((resolve, reject) => {
    const listen = value => {
      const srv = app.listen(value, () => {
        baseUrl = `http://127.0.0.1:${srv.address().port}`;
        site.fetchLogo().catch(() => {});
        resolve({ srv, baseUrl });
      });
      srv.once('error', error => {
        if (error.code === 'EADDRINUSE' && value !== 0) {
          const nextPort = Number(value) + 1;
          console.warn(`[server] Port ${value} is already in use. Trying port ${nextPort}...`);
          listen(nextPort);
        } else {
          reject(error);
        }
      });
    };
    listen(port);
  });
}
async function stop() { if (browser) await browser.close(); }
module.exports = { start, generate, stop, pickTopic, designFor, captionFor };
