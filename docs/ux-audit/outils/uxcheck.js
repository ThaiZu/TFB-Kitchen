// Injected in the page: returns a UX lint report and can draw annotations.
// window.__uxcheck({annotate:true}) -> report
window.__uxcheck = function (opts) {
  opts = opts || {};
  const vw = document.documentElement.clientWidth, vh = window.innerHeight;
  const sx = window.scrollX, sy = window.scrollY;
  const R = [];
  const cs = (el) => getComputedStyle(el);
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const s = cs(e);
      if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false;
      if (e.tagName === 'DIALOG' && !e.open) return false;
      if (e.inert) return false; // behind an open modal: not reachable
    }
    // clipped away by an overflow ancestor (e.g. closed sheet translated off-screen, scrolled-out content)
    let L = r.left, T = r.top, Rr = r.right, B = r.bottom;
    for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
      const s = cs(e);
      if (s.overflowX !== 'visible' || s.overflowY !== 'visible') {
        const pr = e.getBoundingClientRect();
        L = Math.max(L, pr.left); T = Math.max(T, pr.top); Rr = Math.min(Rr, pr.right); B = Math.min(B, pr.bottom);
        if (Rr - L < 1 || B - T < 1) return false;
      }
      if (s.position === 'fixed') { if (B < 0 || T > window.innerHeight) return false; }
    }
    return true;
  };
  const isFixedLayer = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) { const p = cs(e).position; if (p === 'fixed' || p === 'sticky') return e; } return null; };
  const label = (el) => {
    const t = (el.getAttribute('aria-label') || el.innerText || el.value || el.alt || el.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ');
    const cls = (el.className && typeof el.className === 'string') ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
    return el.tagName.toLowerCase() + cls + (t ? ' «' + t.slice(0, 40) + '»' : '');
  };
  const hasOwnText = (el) => [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 0);
  const all = [...document.body.querySelectorAll('*')].filter(e => !e.closest('[data-uxcheck]'));
  const atomSel = 'button,a,input,select,textarea,img,svg,label,h1,h2,h3,h4,h5,h6,p,li,td,th,summary,time';
  const atoms = all.filter(el => {
    if (!visible(el)) return false;
    if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') return false;
    if (el.tagName.toLowerCase() === 'svg' && el.closest('button,a')) return false;
    if (el.matches(atomSel)) return true;
    return hasOwnText(el);
  });
  const rect = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + sx, y: r.top + sy, w: r.width, h: r.height, vx: r.left, vy: r.top }; };
  const boxes = atoms.map(el => ({ el, r: rect(el), fixed: isFixedLayer(el) }));

  // 1. Collisions (same layer, neither contains the other; skip elements fully covered by an opaque layer)
  const opaque = (h) => { const c = cs(h).backgroundColor; return c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c); };
  const coveredAt = (el, x, y) => { for (const h of document.elementsFromPoint(x, y)) { if (h === el || el.contains(h)) return false; if (h.contains(el)) continue; if (opaque(h)) return true; } return false; };
  const fullyCovered = (el) => { const r = el.getBoundingClientRect(); const L = Math.max(r.left, 0) + 1, Rr = Math.min(r.right, vw) - 1, T = Math.max(r.top, 0) + 1, B = Math.min(r.bottom, vh) - 1;
    if (Rr <= L || B <= T) return false; const xs = [L, (L + Rr) / 2, Rr], ys = [T, (T + B) / 2, B];
    return xs.every(x => ys.every(y => coveredAt(el, x, y))); };
  const collisions = [];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const A = boxes[i], B = boxes[j];
    if (!!A.fixed !== !!B.fixed) continue;
    if (A.el.contains(B.el) || B.el.contains(A.el)) continue;
    const ix = Math.min(A.r.x + A.r.w, B.r.x + B.r.w) - Math.max(A.r.x, B.r.x);
    const iy = Math.min(A.r.y + A.r.h, B.r.y + B.r.h) - Math.max(A.r.y, B.r.y);
    if (ix > 2 && iy > 2 && !fullyCovered(A.el) && !fullyCovered(B.el)) {
      // a label wrapping an input is fine; td/li containing text spans already excluded by contains
      collisions.push({ a: label(A.el), b: label(B.el), area: Math.round(ix * iy), box: { x: Math.max(A.r.x, B.r.x), y: Math.max(A.r.y, B.r.y), w: ix, h: iy } });
    }
  }
  // 2. Flow content hidden under fixed/sticky bars, at the current scroll position
  const bars = all.filter(el => visible(el) && ['fixed', 'sticky'].includes(cs(el).position) && el.getBoundingClientRect().width > vw * 0.5)
    .filter(el => !el.parentElement || !isFixedLayer(el.parentElement));
  const underBars = [];
  for (const bar of bars) {
    const br = bar.getBoundingClientRect();
    for (const A of boxes) {
      if (A.fixed) continue;
      if (!A.el.matches('button,a,input,select,textarea,label,summary')) continue;
      const ix = Math.min(A.r.vx + A.r.w, br.right) - Math.max(A.r.vx, br.left);
      const iy = Math.min(A.r.vy + A.r.h, br.bottom) - Math.max(A.r.vy, br.top);
      if (ix > 2 && iy > 4) underBars.push({ el: label(A.el), bar: label(bar).slice(0, 40), hidden: Math.round(iy) + 'px' });
    }
  }
  // 3. Horizontal overflow
  const overflow = [];
  const docOverflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  for (const A of boxes) {
    if (A.r.vx < -1 || A.r.vx + A.r.w > vw + 1) overflow.push({ el: label(A.el), left: Math.round(A.r.vx), right: Math.round(A.r.vx + A.r.w) });
  }
  const clipped = all.filter(el => visible(el) && hasOwnText(el) && el.scrollWidth > el.clientWidth + 1 && ['hidden', 'clip'].includes(cs(el).overflowX)).map(label);
  // 4. Tap targets
  const small = boxes.filter(A => A.el.matches('button,a,input:not([type=hidden]),select,summary,[role=button]') && (A.r.w < 44 || A.r.h < 44))
    .filter(A => !(A.el.tagName === 'A' && cs(A.el).display === 'inline' && A.el.closest('p')))
    .map(A => ({ el: label(A.el), size: Math.round(A.r.w) + '×' + Math.round(A.r.h) }));
  // 5. Pill shapes and edge stripes
  const pills = [], stripes = [], rounds = [];
  for (const el of all) {
    if (!visible(el)) continue;
    const s = cs(el), r = el.getBoundingClientRect();
    const rad = parseFloat(s.borderTopLeftRadius) || 0;
    const painted = s.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(s.borderTopWidth) > 0;
    if (painted && r.height >= 12 && r.width > r.height * 1.25 && rad >= r.height / 2 - 1) pills.push({ el: label(el), size: Math.round(r.width) + '×' + Math.round(r.height) });
    const mn = Math.min(r.width, r.height);
    if (painted && mn >= 4 && rad >= mn / 2 - 1) rounds.push({ el: label(el), size: Math.round(r.width) + '×' + Math.round(r.height), radius: s.borderTopLeftRadius });
    const sides = ['Top', 'Right', 'Bottom', 'Left'].map(k => ({ k, w: parseFloat(s['border' + k + 'Width']) || 0, c: s['border' + k + 'Color'] }));
    const thick = sides.filter(d => d.w >= 3);
    if (thick.length === 1 || (thick.length >= 1 && thick.length < 4 && sides.some(d => d.w > 0 && d.w < 3))) stripes.push({ el: label(el), side: thick[0].k, w: thick[0].w, color: thick[0].c });
    // ::before/::after stripes
    for (const pe of ['::before', '::after']) {
      const ps = getComputedStyle(el, pe);
      if (ps.content && ps.content !== 'none' && ps.position === 'absolute' && ps.backgroundColor !== 'rgba(0, 0, 0, 0)') {
        const w = parseFloat(ps.width), h = parseFloat(ps.height);
        if ((w <= 6 && h > 16) || (h <= 6 && w > 16 && ps.bottom !== 'auto')) stripes.push({ el: label(el) + pe, side: w <= 6 ? 'vertical' : 'horizontal', w: Math.min(w, h), color: ps.backgroundColor });
      }
    }
  }
  // 6. Unequal tiles and gaps among sibling groups
  const unequal = [];
  for (const parent of all) {
    if (!visible(parent)) continue;
    const d = cs(parent).display;
    if (!/flex|grid/.test(d)) continue;
    const kids = [...parent.children].filter(visible);
    if (kids.length < 2 || kids.length > 12) continue;
    if (kids.some(k => { const r = k.getBoundingClientRect(); return r.width < 40 || r.height < 28; })) continue;
    const tags = new Set(kids.map(k => k.tagName + '|' + (k.className || '').toString().split(' ')[0]));
    if (tags.size !== 1) continue; // only homogeneous groups = tiles
    const rs = kids.map(k => k.getBoundingClientRect());
    const sameRow = rs.every(r => Math.abs(r.top - rs[0].top) < 4);
    const ws = rs.map(r => Math.round(r.width)), hs = rs.map(r => Math.round(r.height));
    const wSpread = Math.max(...ws) - Math.min(...ws), hSpread = Math.max(...hs) - Math.min(...hs);
    let gapSpread = 0;
    if (sameRow) { const gaps = rs.slice(1).map((r, i) => Math.round(r.left - rs[i].right)); gapSpread = Math.max(...gaps) - Math.min(...gaps); }
    const pr = parent.getBoundingClientRect();
    const used = sameRow ? (rs[rs.length - 1].right - rs[0].left) / pr.width : 1;
    if ((sameRow && (wSpread > 4 || hSpread > 4 || used < 0.9)) || (!sameRow && hSpread > 6 && kids.length <= 8 && rs.every(r => Math.abs(r.left - rs[0].left) > 2 || true) && wSpread > 4)) {
      unequal.push({ group: label(parent).slice(0, 60), n: kids.length, widths: ws.join('/'), heights: hs.join('/'), fill: Math.round(used * 100) + '%', gapSpread });
    }
  }
  // 7. Multi-line buttons
  const wrapped = boxes.filter(A => A.el.matches('button,a.btn,[role=button]') && A.el.innerText && A.el.innerText.trim().length > 0)
    .filter(A => { // a single label (text node) broken over 2+ lines; stacked content (name + hours) and icons are not wrapping
      const w = document.createTreeWalker(A.el, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) { if (!n.textContent.trim()) continue; const rg = document.createRange(); rg.selectNodeContents(n);
        const mids = [...rg.getClientRects()].filter(r => r.width > 1).map(r => r.top + r.height / 2).sort((a, b) => a - b);
        for (let i = 1; i < mids.length; i++) if (mids[i] - mids[i - 1] > 8) return true; }
      return false; })
    .map(A => label(A.el));
  // 8. Scale inventory
  const spacing = new Map(), fonts = new Map(), radii = new Map(), colors = new Map();
  const bump = (m, k) => m.set(k, (m.get(k) || 0) + 1);
  for (const el of all) {
    if (!visible(el)) continue;
    const s = cs(el);
    for (const p of ['paddingTop', 'paddingLeft', 'marginTop', 'marginBottom', 'rowGap', 'columnGap']) { const v = parseFloat(s[p]); if (v > 0) bump(spacing, Math.round(v)); }
    if (hasOwnText(el)) { bump(fonts, s.fontSize + ' ' + s.fontWeight); bump(colors, s.color); }
    const rad = parseFloat(s.borderTopLeftRadius); if (rad > 0 && rad < 200) bump(radii, Math.round(rad));
  }
  // 9. Contrast of text
  const parseC = (c) => { const m = c.match(/[\d.]+/g); return m ? m.map(Number) : [0, 0, 0, 1]; };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = parseC(cs(e).backgroundColor); if ((c[3] ?? 1) > 0.9 && cs(e).backgroundColor !== 'rgba(0, 0, 0, 0)') return c; } return [234, 228, 220, 1]; };
  const lowContrast = [];
  for (const el of all) {
    if (!visible(el) || !hasOwnText(el)) continue;
    const s = cs(el); const fg = parseC(s.color); if ((fg[3] ?? 1) < 0.5) continue;
    const bg = bgOf(el); const L1 = lum(fg), L2 = lum(bg); const ratio = (Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05);
    const big = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.6 && +s.fontWeight >= 700);
    if (ratio < (big ? 3 : 4.5)) lowContrast.push({ el: label(el), ratio: ratio.toFixed(2), size: s.fontSize });
  }
  const top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => k + ' (' + v + ')');
  const report = {
    url: location.pathname + location.search, viewport: vw + '×' + vh, docOverflowX: docOverflow,
    collisions, underBars, overflow, clipped, small, pills, stripes, rounds, unequal, wrapped, lowContrast,
    spacingValues: spacing.size, spacingTop: top(spacing, 14), fontStyles: fonts.size, fontTop: top(fonts, 10), radii: [...radii.keys()].sort((a, b) => a - b), textColors: colors.size,
  };
  if (opts.annotate) {
    const layer = document.createElement('div'); layer.setAttribute('data-uxcheck', '1');
    layer.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none';
    document.body.appendChild(layer);
    const mark = (b, color, fixedLayer) => { const d = document.createElement('div'); d.style.cssText = `position:${fixedLayer ? 'fixed' : 'absolute'};left:${fixedLayer ? b.vx : b.x}px;top:${fixedLayer ? b.vy : b.y}px;width:${b.w}px;height:${b.h}px;outline:3px solid ${color};background:${color}22;border-radius:3px`; layer.appendChild(d); };
    for (const c of collisions) mark(c.box, '#e0002a');
    for (const A of boxes) if (A.el.matches('button,a,input:not([type=hidden]),select,summary') && (A.r.w < 44 || A.r.h < 44)) mark(A.r, '#ff8c00', !!A.fixed);
  }
  return report;
};
