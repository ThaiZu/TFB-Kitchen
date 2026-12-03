const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const OUT = path.join(__dirname, 'audit', 'annot'); fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://127.0.0.1:8000/kitchen';
const VP = { tablet: { width: 1180, height: 820 }, mobile: { width: 390, height: 844 } };
const go = async (p, r) => { await p.goto(BASE + r, { waitUntil: 'load', timeout: 15000 }); await p.waitForTimeout(1400); };
// m: [n, selector, {nth, all, pos, only:'tablet'|'mobile'}]
// node annotate-one.cjs spec.json [id]
// spec.json : { "<id>": { "route": "/deliveries", "auth": true, "shift": true, "click": "#sel", "scroll": "#sel", "only": "mobile", "m": [[1, ".sel", {"pos":"tr"}], ...] } }
const SPEC = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const S = Object.fromEntries(Object.entries(SPEC).map(([id, v]) => [id, { ...v, shift: v.shift !== false && v.auth !== false, auth: v.auth !== false, run: async p => {
  await go(p, v.route);
  if (v.click) { await p.click(v.click); await p.waitForTimeout(900); }
  if (v.scroll) { await p.evaluate(s => { const t = document.querySelector(s); window.scrollTo({ top: t.getBoundingClientRect().top + scrollY - 130, behavior: 'instant' }); }, v.scroll); await p.waitForTimeout(700); }
} }]));
const only = process.argv[3];
(async () => {
  const b = await chromium.launch();
  for (const [vn, vp] of Object.entries(VP)) for (const [id, st] of Object.entries(S)) {
    if (only && id !== only) continue;
    if (st.only && st.only !== vn) continue;
    const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 2, locale: 'fr-BE', hasTouch: vn === 'mobile' });
    const p = await ctx.newPage();
    if (st.auth !== false) {
    await p.goto(BASE + '/auth', { waitUntil: 'load' });
    await p.selectOption('#shop', { index: 1 }); await p.fill('input[name=login]', 'demo'); await p.fill('input[name=password]', 'demo');
    await Promise.all([p.waitForNavigation({ waitUntil: 'load' }).catch(() => {}), p.click('button[type=submit]')]);
    if (st.shift !== false) await p.evaluate(async () => { const f = new FormData(); f.append('employee_id', '41'); f.append('pin', '1234'); await fetch('/kitchen/ajax/tablet-worker/start', { method: 'POST', body: f }); });
    }
    await st.run(p);
    await p.screenshot({ path: path.join(OUT, `${vn}-${id}-plain.png`) });
    const placed = await p.evaluate((marks) => {
      const vw = innerWidth, vh = innerHeight, res = [];
      const layer = document.createElement('div'); layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647'; document.body.appendChild(layer);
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
        box.style.cssText = `position:absolute;left:${cl.L - 3}px;top:${cl.T - 3}px;width:${cl.R - cl.L + 6}px;height:${cl.B - cl.T + 6}px;border:3px solid #1658E0;border-radius:8px;box-shadow:0 0 0 2px rgba(255,255,255,.85)`;
        layer.appendChild(box);
        const t = document.createElement('div'); const sz = 28; const pos = o.pos || 'tl';
        const fits = (x, y) => x >= 2 && y >= 2 && x + sz <= vw - 2 && y + sz <= vh - 2;
        const R2 = pos.includes('r'), B2 = pos.includes('b');
        const cands = [
          [R2 ? cl.R + 6 : cl.L - sz - 6, B2 ? cl.B - sz : cl.T],          // à l'extérieur, sur le côté
          [R2 ? cl.R - sz : cl.L, B2 ? cl.B + 6 : cl.T - sz - 6],          // à l'extérieur, au-dessus / en dessous
          [R2 ? cl.R - sz - 4 : cl.L + 4, B2 ? cl.B - sz - 4 : cl.T + 4]]; // à l'intérieur
        let [x, y] = cands.find(([a, b]) => fits(a, b)) || cands[2];
        x = Math.min(Math.max(x, 2), vw - sz - 2); y = Math.min(Math.max(y, 2), vh - sz - 2);
        t.textContent = n;
        t.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${sz}px;height:${sz}px;border-radius:7px;background:#1658E0;color:#fff;font:700 16px/28px system-ui,sans-serif;text-align:center;box-shadow:0 0 0 2px #fff`;
        layer.appendChild(t); res.push([n, 'ok']);
      }
      return res;
    }, st.m.filter(([, , o = {}]) => !o.only || o.only === vn));
    await p.screenshot({ path: path.join(OUT, `${vn}-${id}.png`) });
    console.log(vn, id, JSON.stringify(placed));
    await ctx.close();
  }
  await b.close();
})();
