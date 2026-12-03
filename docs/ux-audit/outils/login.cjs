const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1, locale: 'fr-BE' });
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:8000/kitchen/auth', { waitUntil: 'networkidle' });
  await p.screenshot({ path: 'shots/login.png', fullPage: true });
  const html = await p.content();
  require('fs').writeFileSync('login.html', html);
  await b.close();
})();
