// Capture + contrôle d'un écran actuel (avant), sans toucher aux rapports partagés.
// node before-one.cjs <id> <route> [--json sortie.json] [--noauth] [--noshift] [--click "#sel"] [--scroll "#sel"]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const DIR = __dirname, OUT = path.join(DIR, 'audit');
const CHECK = fs.readFileSync(path.join(DIR, 'uxcheck.js'), 'utf8');
const BASE = 'http://127.0.0.1:8000/kitchen';
const VP = { tablet: { width: 1180, height: 820 }, mobile: { width: 390, height: 844 } };
const A = process.argv, id = A[2], route = A[3];
const opt = k => { const i = A.indexOf(k); return i > 0 ? A[i + 1] : null; };
const JSON_OUT = opt('--json'), CLICK = opt('--click'), SCROLL = opt('--scroll');
(async () => {
  const b = await chromium.launch(); const rep = JSON_OUT && fs.existsSync(JSON_OUT) ? JSON.parse(fs.readFileSync(JSON_OUT)) : {};
  for (const [vn, vp] of Object.entries(VP)) {
    const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1, locale: 'fr-BE', hasTouch: vn === 'mobile' });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    if (!A.includes('--noauth')) {
      await p.goto(BASE + '/auth', { waitUntil: 'load' });
      await p.selectOption('#shop', { index: 1 }); await p.fill('input[name=login]', 'demo'); await p.fill('input[name=password]', 'demo');
      await Promise.all([p.waitForNavigation({ waitUntil: 'load' }).catch(() => {}), p.click('button[type=submit]')]);
      if (!A.includes('--noshift')) await p.evaluate(async () => { const f = new FormData(); f.append('employee_id', '41'); f.append('pin', '1234'); await fetch('/kitchen/ajax/tablet-worker/start', { method: 'POST', body: f }); });
    }
    await p.goto(BASE + route, { waitUntil: 'load', timeout: 15000 }); await p.waitForTimeout(1400);
    if (CLICK) { await p.click(CLICK); await p.waitForTimeout(900); }
    if (SCROLL) { await p.evaluate(s => { const t = document.querySelector(s); window.scrollTo({ top: t.getBoundingClientRect().top + scrollY - 130, behavior: 'instant' }); }, SCROLL); await p.waitForTimeout(600); }
    const shot = n => path.join(OUT, 'shots', `${vn}-${id}${n}.png`);
    await p.screenshot({ path: shot('') });
    await p.screenshot({ path: shot('-full'), fullPage: true });
    await p.addScriptTag({ content: CHECK });
    const r = await p.evaluate(() => window.__uxcheck({}));
    r.pageErrors = errs; r.docOverflowX = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    r.height = await p.evaluate(() => document.documentElement.scrollHeight);
    rep[`${vn}/${id}`] = r;
    console.log(`${vn}/${id}`, `coll=${r.collisions.length} ovf=${r.overflow.length}/${r.docOverflowX} small=${r.small.length} pills=${r.pills.length} rounds=${r.rounds.length} stripes=${r.stripes.length} unequal=${r.unequal.length} wrap=${r.wrapped.length} contrast=${r.lowContrast.length} err=${errs.length} h=${r.height}`);
    await ctx.close();
  }
  if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify(rep, null, 1));
  await b.close();
})();
