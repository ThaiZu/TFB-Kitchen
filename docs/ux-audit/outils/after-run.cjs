const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const DIR = __dirname, OUT = path.join(DIR, 'audit', 'after');
fs.mkdirSync(OUT, { recursive: true });
const CHECK = fs.readFileSync(path.join(DIR, 'uxcheck.js'), 'utf8');
const VP = { tablet: { width: 1180, height: 820 }, mobile: { width: 390, height: 844 } };
const SCREENS = (process.argv[2] || 'accueil,journee,checklists,tache,commandes,fiches,produit,produit-cuisson,plus,employe,atelier').split(',');
const OVERLAY = ['plus', 'employe', 'atelier'];
(async () => {
  const b = await chromium.launch();
  const rep = fs.existsSync(path.join(OUT, 'report.json')) ? JSON.parse(fs.readFileSync(path.join(OUT, 'report.json'))) : {};
  for (const [vn, vp] of Object.entries(VP)) for (const s of SCREENS) {
    const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: vn === 'mobile' });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto('file://' + path.join(DIR, 'mock', 'after.html') + '?s=' + s, { waitUntil: 'load' });
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
    const f = n => path.join(OUT, `${vn}-${s}${n}.png`);
    await p.screenshot({ path: f('') });
    if (!OVERLAY.includes(s)) await p.screenshot({ path: f('-full'), fullPage: true });
    await p.addScriptTag({ content: CHECK });
    const r = await p.evaluate(() => window.__uxcheck({}));
    await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await p.waitForTimeout(200);
    const bot = await p.evaluate(() => window.__uxcheck({}));
    r.underBarsAtBottom = bot.underBars; r.pageErrors = errs;
    r.docOverflowX = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    rep[`${vn}/${s}`] = r;
    console.log(`${vn}/${s}`, `coll=${r.collisions.length} under=${r.underBars.length}/${bot.underBars.length} ovf=${r.overflow.length}/${r.docOverflowX} small=${r.small.length} pills=${r.pills.length} rounds=${r.rounds.length} stripes=${r.stripes.length} unequal=${r.unequal.length} wrap=${r.wrapped.length} contrast=${r.lowContrast.length} clip=${r.clipped.length} sp=${r.spacingValues} fonts=${r.fontStyles} err=${errs.length}`);
    await ctx.close();
  }
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(rep, null, 1));
  await b.close();
})();
