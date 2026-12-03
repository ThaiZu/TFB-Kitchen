const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  for (const [n, w, h] of [['desk', 1280, 900], ['phone', 390, 844]]) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto('file://' + __dirname + '/report/index.html'); await p.waitForTimeout(500);
    // force-load lazy images
    await p.evaluate(async () => { for (const i of document.images) i.loading = 'eager'; });
    await p.evaluate(async () => { const H = document.body.scrollHeight; for (let y = 0; y < H; y += 800) { scrollTo(0, y); await new Promise(r => setTimeout(r, 30)); } });
    await p.waitForTimeout(1500);
    const info = await p.evaluate(() => ({
      links: [...document.querySelectorAll('.nav a')].map(a => a.getAttribute('href')),
      bands: [...document.querySelectorAll('.band[id]')].map(e => e.id),
      imgs: document.images.length,
      broken: [...document.images].filter(i => !i.complete || !i.naturalWidth).map(i => i.getAttribute('src')),
      ovf: document.documentElement.scrollWidth - innerWidth,
      autres: !!document.getElementById('autres'),
      wide: [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1 && getComputedStyle(e).position !== 'fixed' && !e.closest('.nav')).slice(0, 5).map(e => e.className || e.tagName),
    }));
    const missing = info.links.filter(h => h.startsWith('#') && !document_has(info.bands, h));
    function document_has(b, h) { return b.includes(h.slice(1)) || ['#top'].includes(h); }
    console.log(n, 'links', info.links.length, 'bands', info.bands.length, 'imgs', info.imgs, 'broken', info.broken, 'ovf', info.ovf, 'autres', info.autres, 'wide', info.wide, 'missing', missing, errs);
    for (const id of process.argv.slice(2)) {
      await p.click(`.nav a[href="#${id}"]`); await p.waitForTimeout(3000);
      const st = await p.evaluate(id => ({ active: document.activeElement.id, cur: document.querySelector('.nav a.on')?.textContent, top: Math.round(document.getElementById(id).getBoundingClientRect().top) }), id);
      console.log(' ', id, JSON.stringify(st));
      await p.screenshot({ path: `report/_${n}-${id}.png` });
    }
    await p.close();
  }
  await b.close();
})();
