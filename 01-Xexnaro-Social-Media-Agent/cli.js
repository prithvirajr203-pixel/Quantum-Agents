// node cli.js                      -> every poster into /output
// node cli.js seo-services google-ads  -> only these
// options: output is fixed at 1080x1080  --style=neon-tech  --bg=scene (no Colab)  --layout=classic|split-info-cards|promo-cards|benefit-grid|editorial|stacked-info|spotlight-icon|color-banner|minimal|orbit
const { start, generate, stop, designFor } = require('./src/service');
const site = require('./src/site');
(async () => {
  const args = process.argv.slice(2), ids = args.filter(a => !a.startsWith('--')), opt = k => args.find(a => a.startsWith(`--${k}=`))?.split('=')[1];
  await start(0); await site.fetchLogo();
  const { topics, live } = await site.getTopics(); console.log(live ? 'service details read from the website' : 'website not reachable - using data/topics.json');
  const fs = require('fs'), path = require('path'); fs.mkdirSync('output', { recursive: true });
  for (const [i, t] of topics.entries()) {
    if (ids.length && !ids.includes(t.id)) continue;
    const d = designFor({ style: opt('style'), layout: opt('layout'), bg: opt('bg') }, t), png = await generate({ topic: t, ...d }, { scale: opt('scale') });
    fs.writeFileSync(path.join('output', `${String(i + 1).padStart(2, '0')}-${t.id}.png`), png); console.log('created', t.id, `(${d.style}, ${d.layout})`);
  }
  await stop(); process.exit(0);
})();
