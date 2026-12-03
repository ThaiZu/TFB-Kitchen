// Groupe p : captures « avant » de la journée de production, état par état (plusieurs clics), mesures et annotations.
// node p-run.cjs before|annot|probe <id[,id2]|all> [--vp tablet|mobile]
// Spécification : annot-p.json { "<id>": { "pd": "open", "route": "/production-day?view=stock", "only": null, "steps": [...], "m": [[n, sel, opts]] } }
// Étapes : ["click", sel, {only, nth}], ["text", "Libellé exact du bouton"], ["times", sel, n], ["fill", sel, valeur], ["photo", sel],
//          ["wait", ms], ["scroll", sel], ["eval", "code"], ["key", "Escape"]
// pd-state est écrit avant chaque état et SUPPRIMÉ à la fin (même en cas d'erreur).
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const DIR = __dirname, STATE = path.join(DIR, 'pd-state');
const BASE = 'http://127.0.0.1:8000/kitchen';
const VP = { tablet: { width: 1180, height: 820 }, mobile: { width: 390, height: 844 } };
const SPEC = JSON.parse(fs.readFileSync(path.join(DIR, 'annot-p.json'), 'utf8'));
const CHECK = fs.readFileSync(path.join(DIR, 'uxcheck.js'), 'utf8');
const MODE = process.argv[2], WHICH = process.argv[3] || 'all';
const vi = process.argv.indexOf('--vp'), ONLYVP = vi > 0 ? process.argv[vi + 1] : null;
const PHOTO = fs.readFileSync(fs.readdirSync('/home/user/TFB-Kitchen/public/assets/webshop-product-images').filter(f => f.startsWith('1610006'))
  .map(f => '/home/user/TFB-Kitchen/public/assets/webshop-product-images/' + f)[0]);
const ids = WHICH === 'all' ? Object.keys(SPEC) : WHICH.split(',');
async function step(p, s, vn) {
  const [k, a, b] = s; const o = (typeof b === 'object' && b) || (typeof a === 'object' && a) || {};
  if (o.only && o.only !== vn) return;
  if (k === 'click') { await p.locator(a).nth(o.nth || 0).click(); await p.waitForTimeout(o.wait || 500); }
  else if (k === 'text') { await p.getByRole('button', { name: a, exact: true }).filter({ visible: true }).first().click(); await p.waitForTimeout(o.wait || 500); }
  else if (k === 'times') { for (let i = 0; i < b; i++) { await p.locator(a).filter({ visible: true }).first().click(); await p.waitForTimeout(450); } }
  else if (k === 'fill') { const l = p.locator(a).first(); await l.fill(String(b)); await l.dispatchEvent('input'); await p.waitForTimeout(300); }
  else if (k === 'photo') { await p.locator(a).first().setInputFiles({ name: 'rebut.webp', mimeType: 'image/webp', buffer: PHOTO }); await p.waitForTimeout(1500); }
  else if (k === 'wait') await p.waitForTimeout(a);
  else if (k === 'scroll') { await p.evaluate(sel => { const t = document.querySelector(sel); if (t.closest('dialog[open]')) t.scrollIntoView({ block: 'start', behavior: 'instant' }); else window.scrollTo({ top: t.getBoundingClientRect().top + scrollY - 130, behavior: 'instant' }); }, a); await p.waitForTimeout(500); }
  else if (k === 'eval') { await p.evaluate(a); await p.waitForTimeout(400); }
  else if (k === 'key') { await p.keyboard.press(a); await p.waitForTimeout(400); }
}
(async () => {
  const b = await chromium.launch();
  const rep = MODE === 'before' && fs.existsSync(path.join(DIR, 'audit', 'before-p.json')) ? JSON.parse(fs.readFileSync(path.join(DIR, 'audit', 'before-p.json'))) : {};
  try {
    for (const id of ids) {
      const st = SPEC[id]; if (!st) { console.log('inconnu', id); continue; }
      fs.writeFileSync(STATE, st.pd + '\n');
      for (const [vn, vp] of Object.entries(VP)) {
        if (ONLYVP && ONLYVP !== vn) continue;
        if (st.only && st.only !== vn) continue;
        const dsf = MODE === 'annot' ? 2 : 1;
        const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: dsf, locale: 'fr-BE', hasTouch: vn === 'mobile' });
        const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
        p.on('dialog', d => d.accept());
        await p.goto(BASE + '/auth', { waitUntil: 'load' });
        await p.selectOption('#shop', { index: 1 }); await p.fill('input[name=login]', 'demo'); await p.fill('input[name=password]', 'demo');
        await Promise.all([p.waitForNavigation({ waitUntil: 'load' }).catch(() => {}), p.click('button[type=submit]')]);
        if (st.shift !== false) await p.evaluate(async () => { const f = new FormData(); f.append('employee_id', '41'); f.append('pin', '1234'); await fetch('/kitchen/ajax/tablet-worker/start', { method: 'POST', body: f }); });
        await p.goto(BASE + st.route, { waitUntil: 'load', timeout: 15000 }); await p.waitForTimeout(1400);
        try { for (const s of st.steps || []) await step(p, s, vn); }
        catch (e) { console.log(vn, id, 'ÉTAPE EN ÉCHEC', e.message.split('\n')[0]); }
        await p.waitForTimeout(500);
        if (MODE === 'probe') {
          await p.screenshot({ path: path.join(DIR, 'audit', 'shots', `${vn}-pd-probe.png`) });
          console.log(vn, id, JSON.stringify(await p.evaluate(() => [...document.querySelectorAll('button,summary,[role=status],.pd-warning,h2,h3')].filter(e => e.getBoundingClientRect().width > 0).map(e => (e.tagName + (e.id ? '#' + e.id : '') + '.' + String(e.className).split(' ')[0] + ': ' + e.textContent.trim().slice(0, 50)))), null, 0));
        } else if (MODE === 'before') {
          const shot = n => path.join(DIR, 'audit', 'shots', `${vn}-${id}${n}.png`);
          await p.screenshot({ path: shot('') });
          const modal = await p.evaluate(() => !!document.querySelector('dialog[open]'));
          if (modal) { // page entière d'un dialogue : on agrandit la fenêtre à la hauteur du contenu du dialogue
            const h = await p.evaluate(() => { const d = document.querySelector('#pd-dialog-body'); return Math.max(innerHeight, innerHeight + d.scrollHeight - d.clientHeight); });
            await p.setViewportSize({ width: vp.width, height: Math.min(h, 4000) }); await p.waitForTimeout(400);
            await p.screenshot({ path: shot('-full') }); await p.setViewportSize(vp); await p.waitForTimeout(300);
          } else await p.screenshot({ path: shot('-full'), fullPage: true });
          await p.addScriptTag({ content: CHECK });
          const E = { collisions: [], overflow: [], small: [], pills: [], rounds: [], stripes: [], unequal: [], wrapped: [], lowContrast: [] };
          const r = await p.evaluate(() => window.__uxcheck({})).catch(e => ({ ...E, checkError: e.message.split('\n')[0] }));
          r.pageErrors = errs; r.docOverflowX = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
          r.height = await p.evaluate(() => document.documentElement.scrollHeight);
          rep[`${vn}/${id}`] = r;
          console.log(`${vn}/${id}`, `coll=${r.collisions.length} ovf=${r.overflow.length}/${r.docOverflowX} small=${r.small.length} pills=${r.pills.length} rounds=${r.rounds.length} stripes=${r.stripes.length} unequal=${r.unequal.length} wrap=${r.wrapped.length} contrast=${r.lowContrast.length} err=${errs.length} h=${r.height}`);
        } else if (MODE === 'annot') {
          const OUT = path.join(DIR, 'audit', 'annot');
          await p.screenshot({ path: path.join(OUT, `${vn}-${id}-plain.png`) });
          const placed = await p.evaluate((marks) => {
            const vw = innerWidth, vh = innerHeight, res = [];
            const host = document.querySelector('dialog[open]') || document.body; // la couche doit être dans la couche supérieure du dialogue
            const layer = document.createElement('div'); layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;margin:0;padding:0;border:0;max-width:none;max-height:none;width:auto;height:auto;background:none'; host.appendChild(layer);
            for (const [n, sel, o = {}] of marks) {
              let els = [...document.querySelectorAll(sel)].filter(e => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none'; });
              if (!o.all) els = els.slice(o.nth || 0, (o.nth || 0) + 1);
              if (!els.length) { res.push([n, 'absent']); continue; }
              let L = 1e9, T = 1e9, R = -1e9, B = -1e9;
              for (const e of els) { const r = e.getBoundingClientRect(); L = Math.min(L, r.left); T = Math.min(T, r.top); R = Math.max(R, r.right); B = Math.max(B, r.bottom); }
              const cl = { L: Math.max(L, 2), T: Math.max(T, 2), R: Math.min(R, vw - 2), B: Math.min(B, vh - 2) };
              if (cl.R - cl.L < 4 || cl.B - cl.T < Math.min(20, (B - T) * 0.5)) { res.push([n, 'hors écran']); continue; }
              const fixedAnc = (e) => { for (; e && e !== document.body; e = e.parentElement) { const ps = getComputedStyle(e).position; if (ps === 'fixed' || ps === 'sticky') return e; } return null; };
              const hit = document.elementFromPoint((cl.L + cl.R) / 2, (cl.T + cl.B) / 2);
              if (!o.under && hit && !els.some(e => e.contains(hit) || hit.contains(e)) && fixedAnc(hit) && !els.some(e => fixedAnc(hit).contains(e))) { res.push([n, 'sous une barre']); continue; }
              const box = document.createElement('div');
              box.style.cssText = `position:absolute;left:${cl.L - 3}px;top:${cl.T - 3}px;width:${cl.R - cl.L + 6}px;height:${cl.B - cl.T + 6}px;border:3px solid #1658E0;border-radius:8px;box-shadow:0 0 0 2px rgba(255,255,255,.85);box-sizing:content-box;margin:0;padding:0`;
              layer.appendChild(box);
              const t = document.createElement('div'); const sz = 28; const pos = o.pos || 'tl';
              const fits = (x, y) => x >= 2 && y >= 2 && x + sz <= vw - 2 && y + sz <= vh - 2;
              const R2 = pos.includes('r'), B2 = pos.includes('b');
              const cands = [[R2 ? cl.R + 6 : cl.L - sz - 6, B2 ? cl.B - sz : cl.T], [R2 ? cl.R - sz : cl.L, B2 ? cl.B + 6 : cl.T - sz - 6], [R2 ? cl.R - sz - 4 : cl.L + 4, B2 ? cl.B - sz - 4 : cl.T + 4]];
              let [x, y] = cands.find(([a, b]) => fits(a, b)) || cands[2];
              x = Math.min(Math.max(x, 2), vw - sz - 2); y = Math.min(Math.max(y, 2), vh - sz - 2);
              t.textContent = n;
              t.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${sz}px;height:${sz}px;border-radius:7px;background:#1658E0;color:#fff;font:700 16px/28px system-ui,sans-serif;text-align:center;box-shadow:0 0 0 2px #fff;margin:0;padding:0`;
              layer.appendChild(t); res.push([n, 'ok']);
            }
            return res;
          }, (st.m || []).filter(([, , o = {}]) => !o.only || o.only === vn));
          await p.screenshot({ path: path.join(OUT, `${vn}-${id}.png`) });
          console.log(vn, id, JSON.stringify(placed));
        }
        await ctx.close();
      }
    }
  } finally {
    try { fs.unlinkSync(STATE); } catch (_) {}
    if (MODE === 'before') fs.writeFileSync(path.join(DIR, 'audit', 'before-p.json'), JSON.stringify(rep, null, 1));
    await b.close();
  }
})();
