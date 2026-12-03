const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const DIR = __dirname, OUT = path.join(DIR, 'audit');
fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });
const CHECK = fs.readFileSync(path.join(DIR, 'uxcheck.js'), 'utf8');
const BASE = 'http://127.0.0.1:8000/kitchen';
const VIEWPORTS = { tablet: { width: 1180, height: 820 }, mobile: { width: 390, height: 844 } };
const only = process.argv[2]; // optional state filter

const go = async (p, r) => { await p.goto(BASE + r, { waitUntil: 'load', timeout: 15000 }); await p.waitForTimeout(1400); };
const STATES = [
  { id: 'login', auth: false, run: p => go(p, '/auth') },
  { id: 'dashboard-anon', shift: false, run: p => go(p, '/dashboard') },
  { id: 'worker-modal', shift: false, run: async p => { await go(p, '/dashboard'); await p.click('#tabletWorkerStatus [data-shift-action=login]'); await p.waitForTimeout(900); } , viewportOnly: true },
  { id: 'production-day-noworker', shift: false, run: p => go(p, '/production-day') },
  { id: 'dashboard', run: p => go(p, '/dashboard') },
  { id: 'menu', run: async p => { await go(p, '/dashboard'); await p.click('#appHamburger'); await p.waitForTimeout(700); }, viewportOnly: true },
  { id: 'sector-modal', run: async p => { await go(p, '/dashboard'); await p.click('#productionSectorButton'); await p.waitForTimeout(900); }, viewportOnly: true },
  { id: 'production-day', run: p => go(p, '/production-day') },
  { id: 'production-day-help', run: async p => { await go(p, '/production-day'); await p.click('#pd-help summary'); await p.waitForTimeout(400); } },
  { id: 'production-plan', run: p => go(p, '/production-plan') },
  { id: 'product-labels', run: p => go(p, '/product-labels') },
  { id: 'checklists', run: p => go(p, '/checklists') },
  { id: 'checklist-task', run: p => go(p, '/checklists?checklist_id=1') },
  { id: 'orders', run: p => go(p, '/orders') },
  { id: 'order-detail', run: p => go(p, '/orders/1042') },
  { id: 'order-new', run: p => go(p, '/orders/new') },
  { id: 'product-cards', run: p => go(p, '/knowledge/products') },
  { id: 'product-card-detail', run: p => go(p, '/knowledge/products/1') },
  { id: 'product-sheet', run: p => go(p, '/knowledge/products/13') },
  { id: 'product-sheet-baking', run: async p => { await go(p, '/knowledge/products/13'); await p.click('#ficheBakingTab'); await p.waitForTimeout(500); } },
  { id: 'deliveries', run: p => go(p, '/deliveries') },
  { id: 'material-stocktaking', run: p => go(p, '/material-stocktaking') },
  { id: 'complaints', run: p => go(p, '/complaints') },
  { id: 'complaint-new', run: p => go(p, '/complaints/new') },
  { id: 'profile', run: p => go(p, '/me') },
  { id: 'error-404', run: p => go(p, '/page-inexistante') },
];

(async () => {
  const b = await chromium.launch();
  const reports = fs.existsSync(path.join(OUT, 'report.json')) ? JSON.parse(fs.readFileSync(path.join(OUT, 'report.json'))) : {};
  for (const [vpName, vp] of Object.entries(VIEWPORTS)) {
    for (const st of STATES) {
      if (only && !st.id.startsWith(only)) continue;
      const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1, locale: 'fr-BE', hasTouch: vpName === 'mobile' });
      const p = await ctx.newPage();
      const errors = []; p.on('pageerror', e => errors.push(e.message));
      try {
        if (st.auth !== false) {
          await p.goto(BASE + '/auth', { waitUntil: 'load' });
          await p.selectOption('#shop', { index: 1 });
          await p.fill('input[name=login]', 'demo'); await p.fill('input[name=password]', 'demo');
          await Promise.all([p.waitForNavigation({ waitUntil: 'load' }).catch(() => {}), p.click('button[type=submit]')]);
          if (st.shift !== false) await p.evaluate(async () => { const f = new FormData(); f.append('employee_id', '41'); f.append('pin', '1234'); await fetch('/kitchen/ajax/tablet-worker/start', { method: 'POST', body: f }); });
        }
        await st.run(p);
        const key = `${vpName}/${st.id}`;
        const shot = (n) => path.join(OUT, 'shots', `${vpName}-${st.id}${n}.png`);
        await p.screenshot({ path: shot('') });
        if (!st.viewportOnly) await p.screenshot({ path: shot('-full'), fullPage: true });
        await p.addScriptTag({ content: CHECK });
        const top = await p.evaluate(() => window.__uxcheck({}));
        await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await p.waitForTimeout(300);
        const bottom = await p.evaluate(() => window.__uxcheck({}));
        await p.evaluate(() => window.scrollTo(0, 0));
        await p.waitForTimeout(200);
        await p.evaluate(() => window.__uxcheck({ annotate: true }));
        await p.screenshot({ path: shot('-annotated'), fullPage: !st.viewportOnly });
        top.underBarsAtBottom = bottom.underBars;
        top.pageErrors = errors;
        top.height = await p.evaluate(() => document.documentElement.scrollHeight);
        reports[key] = top;
        console.log(key, `coll=${top.collisions.length} under=${top.underBars.length}/${bottom.underBars.length} ovf=${top.overflow.length}/${top.docOverflowX} small=${top.small.length} pills=${top.pills.length} stripes=${top.stripes.length} unequal=${top.unequal.length} wrap=${top.wrapped.length} contrast=${top.lowContrast.length} sp=${top.spacingValues} fonts=${top.fontStyles} err=${errors.length}`);
      } catch (e) { console.log(vpName, st.id, 'ERR', e.message.split('\n')[0]); }
      await ctx.close();
    }
  }
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(reports, null, 1));
  await b.close();
})();
