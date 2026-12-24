/* Les pages du module Vente. Une page = une fonction ; aucune donnée n'est inventée ici. */
(() => {
const host = document.getElementById('vente');
if (!host) return;
const ROOT = host.dataset.root, body = document.getElementById('venteBody'), drawerBox = document.getElementById('venteDrawer');
const S = JSON.parse(document.getElementById('venteSeed').textContent), T = JSON.parse(document.getElementById('venteText').textContent);
const lang = document.documentElement.lang || 'fr';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const t = (k, n) => (T['v_' + k] ?? '').replace('{n}', n ?? '');
const flat = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/gi, 'oe').toLowerCase();
// Chaque mot compte, dans n'importe quel ordre, au singulier ou au pluriel : « cougnous chocolat ».
const finds = (text, q) => { const all = flat(text); return flat(q).split(/\s+/).filter(Boolean).every(w => all.includes(w) || (w.length > 3 && /[sx]$/.test(w) && all.includes(w.slice(0, -1)))); };
const money = n => new Intl.NumberFormat(lang === 'nl' ? 'nl-BE' : lang === 'fr' ? 'fr-BE' : lang, {style: 'currency', currency: 'EUR'}).format(n);
const num = n => new Intl.NumberFormat(lang, {maximumFractionDigits: 3}).format(n);
const pieces = n => t(n > 1 ? 'pieces' : 'piece', num(n));
const icon = (d, s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const SEARCH = icon('<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>', 20), CROSS = icon('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>');
const CUP = icon('<path d="M5 9h12v6a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5z"/><path d="M17 10h1.5a2.5 2.5 0 0 1 0 5H17"/><path d="M9 3v2.5M13 3v2.5"/>', 96);
const CAMERA = icon('<path d="M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="4"/>');
const seg = (id, options, current) => `<div class="or-seg" id="${id}">${Object.entries(options).map(([k, v]) => `<button type="button" data-k="${k}" aria-pressed="${k === current}">${esc(v)}</button>`).join('')}</div>`;
const press = (box, b) => [...box.querySelectorAll('button')].forEach(x => x.setAttribute('aria-pressed', String(x === b)));
const search = (id, label, value = '') => `<label class="or-search">${SEARCH}<input type="search" id="${id}" placeholder="${esc(label)}" aria-label="${esc(label)}" value="${esc(value)}" autocomplete="off"></label>`;
const notice = (text, kind = '') => `<p class="or-notice ${kind}" role="status">${esc(text)}</p>`;
const failure = text => `${notice(text, 'or-notice-err')}<button type="button" class="or-btn" data-reload>${esc(t('retry'))}</button>`;
const emptyRow = text => `<p class="vt-empty">${esc(text)}</p>`;
const snack = (ok, text) => window.showSnack?.(ok, text);
const day = iso => new Date(iso + 'T12:00:00');
const dayName = iso => { const s = new Intl.DateTimeFormat(lang, {weekday: 'long', day: 'numeric', month: 'long'}).format(day(iso)); return s[0].toUpperCase() + s.slice(1); };
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const shiftNeeded = () => window.dispatchEvent(new CustomEvent('kitchen:worker-session-expired'));
document.addEventListener('click', e => { if (e.target.closest('[data-reload]')) location.reload(); });

async function call(path, data) {
    try {
        const r = await fetch(ROOT + path, {method: data === undefined ? 'GET' : 'POST', credentials: 'same-origin',
            headers: {'X-Requested-With': 'XMLHttpRequest', ...(data === undefined ? {} : {'Content-Type': 'application/json'})}, body: data === undefined ? undefined : JSON.stringify(data)});
        const json = await r.json();
        return {status: r.status, ok: r.ok && json.success === true, ...json};
    } catch (_) { return {status: 0, ok: false}; }
}

/* ---------- tiroir ---------- */
let from = null;
function closeDrawer() { if (!drawerBox.innerHTML) return; drawerBox.innerHTML = ''; document.body.style.overflow = ''; if (from?.isConnected) from.focus({preventScroll: true}); from = null; }
function drawer(title, sub, html, foot, opener) {
    from = opener || null;
    drawerBox.innerHTML = `<div class="vt-shade"></div><div class="vt-draw" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header><div><h2 tabindex="-1">${esc(title)}</h2><p>${esc(sub)}</p></div><button type="button" class="vt-x" aria-label="${esc(t('close'))}">${CROSS}</button></header><div class="vt-body">${html}</div>${foot ? `<footer>${foot}</footer>` : ''}</div>`;
    document.body.style.overflow = 'hidden';
    drawerBox.querySelector('h2').focus();
    drawerBox.querySelector('.vt-x').onclick = drawerBox.querySelector('.vt-shade').onclick = closeDrawer;
}
document.addEventListener('keydown', e => {
    if (!drawerBox.innerHTML || document.querySelector('.modal.show')) return;
    if (e.key === 'Escape') return closeDrawer();
    if (e.key !== 'Tab') return;
    const all = [...drawerBox.querySelectorAll('button:not([disabled]),a[href],input')], a = all[0], z = all[all.length - 1];
    if (e.shiftKey && (document.activeElement === a || document.activeElement.tagName === 'H2')) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
}, true);

/* Un travail commencé survit à un changement de personne, de langue ou de page, pour la journée. */
const draftKey = name => `kitchen-vente-draft:${name}:${S.shop}`;
function readDraft(name) { try { const x = JSON.parse(sessionStorage.getItem(draftKey(name))); return x?.day === S.today ? x.data : null; } catch (_) { return null; } }
function keepDraft(name, data, light) {
    for (const value of [data, light]) {
        try { value ? sessionStorage.setItem(draftKey(name), JSON.stringify({day: S.today, data: value})) : sessionStorage.removeItem(draftKey(name)); return; } catch (_) { /* trop lourd : on garde l'essentiel */ }
    }
}

const PAGES = {pickup, order, allergens, waste, end, products, product};

/* ---------- à retirer ---------- */
function pickup() {
    if (S.orders === null) { body.innerHTML = failure(t('orders_error')); setInterval(async () => { if (!document.hidden && (await call('/ajax/vente/pickup')).ok) location.reload(); }, 30000); return; }
    const V = {when: 'today', state: 'todo', sort: 'time', q: ''};
    let tomorrow = addDays(S.today, 1);
    let fresh = Date.now(), total = null, asking = false;
    const isDone = o => o.status === 'picked_up' || o.status === 'unpicked';
    body.innerHTML = `<div class="vt-g3">${seg('pWhen', {today: t('today'), tomorrow: t('tomorrow'), week: t('week')}, V.when)}${seg('pState', {todo: t('to_give'), done: t('given')}, V.state)}${seg('pSort', {time: t('by_time'), name: t('by_name')}, V.sort)}</div><div class="vt-bar">${search('pFind', t('search_order'))}</div><div id="pStale"></div><div id="pList"></div>`;
    const qty = l => num(l.q) + (l.part ? ' × ' + l.part : '');
    const row = o => `<button type="button" class="vt-row vt-orow" data-order="${o.id}"><b>${esc(o.time || '–')}</b><span><strong>${esc(o.client || t('no_client'))}</strong><small>${esc(o.phone || t('no_phone'))}</small></span><span>${o.lines.length ? esc(pieces(o.lines.reduce((a, l) => a + l.q, 0))) : ''}${o.lines.filter(l => l.part).map(l => `<small>${esc(qty(l) + ' ' + l.name)}</small>`).join('')}</span><span>${esc(t('status_' + o.status))}</span><span class="r"><b>${esc(money(o.total))}</b><small>${esc(t(o.sale ? 'sale_yes' : 'sale_no'))}</small></span></button>`;
    function draw() {
        const q = flat(V.q.trim()), digits = V.q.replace(/\D/g, '');
        const rows = S.orders.filter(o => (V.when === 'week' || o.date === (V.when === 'today' ? S.today : tomorrow)) && isDone(o) === (V.state === 'done')
            && (!q || flat(o.client).includes(q) || String(o.id).includes(V.q.trim()) || (digits.length > 3 && o.phone.replace(/\D/g, '').includes(digits))));
        const by = V.sort === 'name' ? (a, b) => a.client.localeCompare(b.client, lang) || a.time.localeCompare(b.time) : (a, b) => a.time.localeCompare(b.time) || a.id - b.id;
        const days = [...new Set(rows.map(o => o.date))].sort();
        $('pList').innerHTML = days.map(d => `<h2 class="vt-day">${esc(dayName(d))}</h2><div class="or-card vt-list">${rows.filter(o => o.date === d).sort(by).map(row).join('')}</div>`).join('') || `<div class="or-card">${emptyRow(t('no_orders'))}</div>`;
    }
    for (const [id, key] of [['pWhen', 'when'], ['pState', 'state'], ['pSort', 'sort']]) $(id).onclick = e => { const b = e.target.closest('button'); if (b) { V[key] = b.dataset.k; press($(id), b); draw(); } };
    $('pFind').oninput = e => { V.q = e.target.value; draw(); };
    $('pList').onclick = e => { const b = e.target.closest('[data-order]'); if (b) detail(S.orders.find(o => o.id === +b.dataset.order), b); };
    function detail(o, opener) {
        const lines = o.lines.map(l => `<div class="vt-item"><b>${esc(qty(l))}</b><span><strong>${esc(l.name)}</strong>${l.note ? `<small>${esc(l.note)}</small>` : ''}</span></div>`).join('') || notice(t('no_lines'), 'or-notice-err');
        drawer(o.client || t('no_client'), [dayName(o.date) + (o.time ? ', ' + o.time : ''), o.phone || t('no_phone'), t('number', o.id)].join(' · '),
            lines + (o.comment ? notice(o.comment) : '') + (o.sale ? '' : notice(t('sale_no_help'))),
            `<div class="vt-line"><span>${esc(t(o.sale ? 'sale_yes' : 'sale_no'))}</span><strong>${esc(money(o.total))}</strong></div><p id="pMsg" role="alert" class="vt-err" hidden></p>${isDone(o) ? `<div class="vt-line"><strong>${esc(t('status_' + o.status))}</strong></div>` : o.give ? `<button type="button" class="or-btn or-btn-p" id="pGive" ${o.lines.length ? '' : 'disabled'}>${esc(t('give'))}</button>` : `<small>${esc(t('give_test'))}</small>`}`, opener);
        const b = $('pGive');
        if (!b) return;
        // Deux touches : il n'y a pas de retour en arrière.
        let sure = false;
        b.onclick = async () => {
            if (!sure) { sure = true; b.textContent = t('give_sure'); return; }
            b.disabled = true;
            const r = await call(`/ajax/vente/orders/${o.id}/handover`, {confirm: true});
            if (r.order) Object.assign(o, r.order);
            if (r.ok) { closeDrawer(); draw(); snack(true, t('give_ok')); return; }
            if (r.reason === 'shift') { b.disabled = false; $('pMsg').textContent = t('need_shift'); $('pMsg').hidden = false; shiftNeeded(); return; }
            $('pMsg').textContent = t({done: 'give_done', not_ready: 'give_test', changed: 'give_changed', failed: 'give_failed', order: 'give_failed'}[r.reason] || 'give_unknown');
            $('pMsg').hidden = false;
            b.disabled = r.reason !== 'failed';
            draw();
        };
    }
    // L'écran d'accueil du module reste ouvert toute la journée.
    async function refresh() {
        if (asking || document.hidden || drawerBox.innerHTML) return;
        asking = true;
        const r = await call('/ajax/vente/pickup');
        asking = false;
        if (drawerBox.innerHTML) return;
        if (!r.ok) { $('pStale').innerHTML = notice(t('orders_stale', new Date(fresh).toLocaleTimeString(lang, {hour: '2-digit', minute: '2-digit'})), 'or-notice-err'); return; }
        const id = document.activeElement?.dataset?.order;
        S.orders = r.orders; S.today = r.today; tomorrow = addDays(S.today, 1); fresh = Date.now(); $('pStale').innerHTML = '';
        draw();
        if (id) body.querySelector(`[data-order="${id}"]`)?.focus({preventScroll: true});
    }
    setInterval(() => { if (Date.now() - fresh > 60000) refresh(); }, 20000);
    document.addEventListener('visibilitychange', refresh);
    document.addEventListener('orders:count', e => { if (total !== null && e.detail.total !== total) refresh(); total = e.detail.total; });
    addEventListener('kitchen:worker-session-restored', () => { if ($('pMsg')) $('pMsg').hidden = true; });
    draw();
}

/* ---------- allergènes ---------- */
/* Les 14 allergènes. Dessins Lucide (licence ISC), complétés dans le même style. « f » : la partie teintée. */
const ALLERGEN_ICONS = {
    cereals_gluten: '<path d="M2 22 16 8"/><path class="f" d="M3.47 12.53 5 11l1.53 1.53a3.5 3.5 0 0 1 0 4.94L5 19l-1.53-1.53a3.5 3.5 0 0 1 0-4.94"/><path class="f" d="M7.47 8.53 9 7l1.53 1.53a3.5 3.5 0 0 1 0 4.94L9 15l-1.53-1.53a3.5 3.5 0 0 1 0-4.94"/><path class="f" d="M11.47 4.53 13 3l1.53 1.53a3.5 3.5 0 0 1 0 4.94L13 11l-1.53-1.53a3.5 3.5 0 0 1 0-4.94"/><path class="f" d="M20 2h2v2a4 4 0 0 1-4 4h-2V6a4 4 0 0 1 4-4"/><path class="f" d="M11.47 17.47 13 19l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L5 19l1.53-1.53a3.5 3.5 0 0 1 4.94 0"/><path class="f" d="M15.47 13.47 17 15l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L9 15l1.53-1.53a3.5 3.5 0 0 1 4.94 0"/><path class="f" d="M19.47 9.47 21 11l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L13 11l1.53-1.53a3.5 3.5 0 0 1 4.94 0"/>',
    crustaceans: '<path d="M10 2a3.28 3.28 0 0 0 3.227 1.798l6.17-.561A1 1 0 1 1 19.614 8H8.5a6.44 6.44 0 0 0-5.63 9.75A6.5 6.5 0 0 0 8.5 21c1.38 0 2-.5 2.5-1"/><path d="M10 8a8.5 8.5 0 0 0 0 8"/><path d="M11 22c-.5-.5-1.12-1-2.5-1a1 1 0 0 1 0-5H12a7 7 0 0 0 7-7V8"/><path d="M13 12h.01"/><path d="M8 16c-2 0-4.5-4-4-6"/>',
    eggs: '<path class="f" d="M12 2C8 2 4 8 4 14a8 8 0 0 0 16 0c0-6-4-12-8-12"/><path d="M8 13.5c0-2.5 1-4.7 2.5-6.2"/>',
    fish: '<path class="f" d="M6.5 12c.94-3.46 4.94-6 8.5-6s6.06 2.54 7 6c-.94 3.47-3.44 6-7 6s-7.56-2.53-8.5-6"/><path d="M18 12v.5"/><path d="M16 17.93a9.77 9.77 0 0 1 0-11.86"/><path d="M7 10.67C7 8 5.58 5.97 2.73 5.5c-1 1.5-1 5 .23 6.5-1.24 1.5-1.24 5-.23 6.5C5.58 18.03 7 16 7 13.33"/><path d="M10.46 7.26C10.2 5.88 9.17 4.24 8 3h5.8a2 2 0 0 1 1.98 1.67l.23 1.4"/><path d="m16.01 17.93-.23 1.4A2 2 0 0 1 13.8 21H9.5a5.96 5.96 0 0 0 1.49-3.98"/>',
    peanuts: '<g transform="rotate(38 12 12)"><path class="f" d="M12 1.8a4.7 4.7 0 0 1 4.2 6.9c-.7 1.3-.6 2.4.2 3.7a5.4 5.4 0 1 1-8.8 0c.8-1.3.9-2.4.2-3.7A4.7 4.7 0 0 1 12 1.8z"/><path d="M10.2 5.7h.01M13.6 6.8h.01M11.9 10.6h.01M9.7 14.8h.01M13.9 14h.01M12.3 17.9h.01"/></g>',
    soybeans: '<g transform="rotate(-42 12 12)"><path class="f" d="M1.8 12c1.2-2.9 3.2-4.5 5.2-4.5 1 0 1.7.6 2.5.6S11 7.5 12 7.5s1.7.6 2.5.6 1.5-.6 2.5-.6c2 0 4 1.6 5.2 4.5-1.2 2.9-3.2 4.5-5.2 4.5-1 0-1.7-.6-2.5-.6s-1.5.6-2.5.6-1.7-.6-2.5-.6-1.5.6-2.5.6c-2 0-4-1.6-5.2-4.5z"/><circle cx="7.2" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="16.8" cy="12" r="1.7"/></g>',
    milk: '<path d="M8 2h8"/><path d="M9 2v2.789a4 4 0 0 1-.672 2.219l-.656.984A4 4 0 0 0 7 10.212V20a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-9.789a4 4 0 0 0-.672-2.219l-.656-.984A4 4 0 0 1 15 4.788V2"/><path d="M7 15a6.47 6.47 0 0 1 5 0 6.47 6.47 0 0 0 5 0"/><path class="f n" d="M7 15a6.47 6.47 0 0 1 5 0 6.47 6.47 0 0 0 5 0v5a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2z"/>',
    nuts: '<path d="M16.847 5.847 20 9a7.23 7.23 0 0 1 1.551 7.516C21.241 17.352 21 17.932 21 19v1a1 1 0 0 1-1 1h-1c-1.069 0-1.648.242-2.485.552A7.2 7.2 0 0 1 9.002 20l-3.155-3.153"/><path class="f" d="M18.21 5.43c-1.71.69-5.07 1.07-6.71 1.07.46 1.38.91 2.74.61 4.88a.88.88 0 0 1-.73.74c-1.78.28-3.54-.17-4.88-.62 0 1.64-.38 5-1.07 6.71-.21.52-.82.55-1.17.12A10 10 0 0 1 18.33 4.26c.43.35.4.97-.12 1.17"/><path d="M4.93 4.93 3 3a.7.7 0 0 1 0-1"/>',
    celery: '<path class="f" d="M7.5 22c.2-4-.4-7-2-9.5l2.6-1.2 2 3 .4-5h3l.4 5 2-3 2.6 1.2c-1.6 2.5-2.2 5.5-2 9.5z"/><path d="M10.2 14.3c.4 2.5.4 5 .3 7.7M13.8 14.3c-.4 2.5-.4 5-.3 7.7"/><path d="M5.5 12.5C3.5 12 2.3 10.3 2.5 8.3c1-.2 1.7 0 2.3.5.1-1.3.7-2.2 1.7-2.8 1.3 1.5 2 3.4 1.6 5.3M18.5 12.5c2-.5 3.2-2.2 3-4.2-1-.2-1.7 0-2.3.5-.1-1.3-.7-2.2-1.7-2.8-1.3 1.5-2 3.4-1.6 5.3M10.5 9.3C9 8 8.6 6.3 9.3 4.5c.8.1 1.3.4 1.7.9.1-1.3.4-2.3 1-3.2.6.9.9 1.9 1 3.2.4-.5.9-.8 1.7-.9.7 1.8.3 3.5-1.2 4.8"/>',
    mustard: '<path d="M11 5l.4-3h1.2l.4 3"/><path d="M9 5h6v3.5H9z"/><path d="M9 8.5c-1.4.6-2 1.7-2 3.2V20a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-8.3c0-1.5-.6-2.6-2-3.2"/><path class="f" d="M12 12.2c1.5 1.6 2.2 2.7 2.2 3.9a2.2 2.2 0 0 1-4.4 0c0-1.2.7-2.3 2.2-3.9z"/>',
    sesame_seeds: '<path class="f" d="M0-3.7C1.7-2 2.4-.7 2.4.6a2.4 2.4 0 0 1-4.8 0C-2.4-.7-1.7-2 0-3.7z" transform="translate(6.5 8) rotate(-30)"/><path class="f" d="M0-3.7C1.7-2 2.4-.7 2.4.6a2.4 2.4 0 0 1-4.8 0C-2.4-.7-1.7-2 0-3.7z" transform="translate(16.5 6.5) rotate(25)"/><path class="f" d="M0-3.7C1.7-2 2.4-.7 2.4.6a2.4 2.4 0 0 1-4.8 0C-2.4-.7-1.7-2 0-3.7z" transform="translate(11.5 13.5) rotate(5)"/><path class="f" d="M0-3.7C1.7-2 2.4-.7 2.4.6a2.4 2.4 0 0 1-4.8 0C-2.4-.7-1.7-2 0-3.7z" transform="translate(5.5 18.2) rotate(40)"/><path class="f" d="M0-3.7C1.7-2 2.4-.7 2.4.6a2.4 2.4 0 0 1-4.8 0C-2.4-.7-1.7-2 0-3.7z" transform="translate(18 17.2) rotate(-35)"/>',
    sulphur_dioxide_sulphites: '<path d="M8 22h8"/><path d="M7 10h10"/><path d="M12 15v7"/><path d="M12 15a5 5 0 0 0 5-5c0-2-.5-4-2-8H9c-1.5 4-2 6-2 8a5 5 0 0 0 5 5"/><path class="f n" d="M7 10h10a5 5 0 0 1-10 0z"/>',
    lupin: '<path d="M12 22v-6M12 20c-2.500 0-4-1-5-2.800M12 20c2.500 0 4-1 5-2.800"/><circle class="f" cx="12" cy="3.6" r="1.6"/><circle class="f" cx="9.7" cy="7.2" r="2"/><circle class="f" cx="14.3" cy="7.2" r="2"/><circle class="f" cx="9" cy="11.6" r="2.3"/><circle class="f" cx="15" cy="11.6" r="2.3"/><circle class="f" cx="12" cy="15" r="1.6"/>',
    molluscs: '<path class="f" d="M9 21h6l.8-2.2C19 17 21.5 14 21.5 10.8 21.5 6 17.2 2.8 12 2.8S2.5 6 2.5 10.8C2.5 14 5 17 8.2 18.8z"/><path d="M12 18V7M9.5 18 6.5 8.5M14.5 18l3-9.5"/>',
};
const allergenIcon = code => ALLERGEN_ICONS[code] ? `<svg class="vt-ai" viewBox="0 0 24 24" aria-hidden="true">${ALLERGEN_ICONS[code]}</svg>` : '';
// Le nom reste toujours écrit : un dessin seul se confond, et un code inconnu n'en a pas.
const allergenList = (codes, lead = '') => `<span class="vt-als">${lead && `<span>${esc(lead)}</span>`}${codes.map(a => `<span>${allergenIcon(a)}${esc(allergenName(a))}</span>`).join('')}</span>`;
const allergenName = code => T['v_a_' + code] ?? code.replace(/_/g, ' ');
function allergens() {
    if (S.products === null) { body.innerHTML = failure(t('al_error')); return; }
    const KNOWN = ['cereals_gluten', 'milk', 'eggs', 'nuts', 'peanuts', 'soybeans', 'sesame_seeds', 'fish', 'mustard'];
    const found = [...new Set(S.products.flatMap(p => p.al || []))], codes = [...KNOWN.filter(c => found.includes(c)), ...found.filter(c => !KNOWN.includes(c)).sort()];
    const V = {pick: new Set(), side: 'with', q: ''};
    const complete = KNOWN.every(c => found.includes(c)) && found.length === KNOWN.length;
    body.innerHTML = `<p class="vt-lead">${esc(t('al_lead'))}</p><div class="vt-al" id="aPick" style="--n:${codes.length}">${codes.map(c => `<button type="button" data-a="${esc(c)}" aria-pressed="false">${allergenIcon(c)}${esc(allergenName(c))}</button>`).join('')}</div>${notice(t(complete ? 'al_missing' : 'al_missing_one'))}<div class="vt-bar">${search('aFind', t('search'))}<div id="aSide"></div></div><p class="vt-lead" id="aHelp"></p><div class="or-card vt-list" id="aList"></div><p class="vt-foot-note">${esc(t('al_trace'))}</p>`;
    const hits = p => (p.al || []).filter(a => V.pick.has(a));
    // Jamais « sans » : une fiche peut avoir des codes et en oublier un.
    const side = p => !p.al ? 'empty' : hits(p).length ? 'with' : 'check';
    function draw() {
        const rows = S.products.filter(p => finds(p.name + ' ' + p.base, V.q)), n = {with: 0, check: 0, empty: 0};
        rows.forEach(p => n[side(p)]++);
        const on = V.pick.size > 0;
        $('aSide').innerHTML = on ? seg('aSeg', {with: `${t('al_with')} (${n.with})`, check: `${t('al_check')} (${n.check})`, empty: `${t('al_empty')} (${n.empty})`}, V.side) : '';
        $('aHelp').textContent = on ? t('al_' + V.side + '_help') : '';
        $('aHelp').hidden = !on;
        const L = on ? rows.filter(p => side(p) === V.side) : rows;
        $('aList').innerHTML = L.map(p => `<button type="button" class="vt-row vt-arow" data-p="${p.id}"><span><strong>${esc(p.name)}</strong><small>${esc(p.cat)}</small></span><span class="${!p.al || hits(p).length ? 'vt-out' : ''}">${p.al ? allergenList(hits(p).length ? hits(p) : p.al, t('al_contains')) : esc(t('al_none'))}${p.menu ? `<small>${esc(t('al_menu'))}</small>` : ''}</span></button>`).join('') || emptyRow(t('none'));
    }
    $('aPick').onclick = e => { const b = e.target.closest('button'); if (!b) return; const a = b.dataset.a; V.pick.has(a) ? V.pick.delete(a) : V.pick.add(a); b.setAttribute('aria-pressed', String(V.pick.has(a))); if (V.pick.size === 1) V.side = 'with'; draw(); };
    $('aSide').onclick = e => { const b = e.target.closest('button'); if (b) { V.side = b.dataset.k; draw(); $('aSide').querySelector(`[data-k="${V.side}"]`).focus({preventScroll: true}); } };
    $('aFind').oninput = e => { V.q = e.target.value; draw(); };
    $('aList').onclick = e => {
        const b = e.target.closest('[data-p]'); if (!b) return;
        const p = S.products.find(x => x.id === +b.dataset.p);
        drawer(p.name, p.cat, `${p.al ? allergenList(p.al, t('al_contains')) : notice(t('al_none'), 'or-notice-err')}${p.menu ? notice(t('al_menu')) : ''}<h3>${esc(t('ingredients'))}</h3><p>${esc(p.ing || t('no_ingredients'))}</p>${notice(t(p.al ? 'al_check_help' : 'al_empty_help'))}`,
            `<a class="or-btn" href="${ROOT}/vente/products/${p.id}">${esc(t('open_sheet'))}</a>`, b);
    };
    draw();
}

/* ---------- commande au comptoir ---------- */
function order() {
    if (S.products === null) { body.innerHTML = failure(t('catalog_error')); return; }
    const byId = new Map(S.products.map(p => [p.id, p]));
    const N = {step: 0, client: null, q: new Map(), date: S.today, time: '', note: '', find: '', cat: null, who: '', form: false, touched: false, other: false, sending: false, done: false};
    const NEXT = [0, 1, 2, 3, 4, 5, 6].map(n => { const d = day(S.today); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
    const locked = () => N.sending;
    const sum = () => [...N.q].reduce((a, [id, q]) => a + Math.round(byId.get(id).price * q * 100), 0) / 100;
    const count = () => [...N.q.values()].reduce((a, b) => a + b, 0);
    const ready = () => [N.client, count() > 0, N.date && N.time][N.step];
    const old = readDraft('order');
    if (old) { Object.assign(N, old, {q: new Map(old.q.filter(([id]) => byId.get(id)?.price != null))}); if (N.date < S.today) N.date = S.today; N.other = !NEXT.includes(N.date); if (old.sent) N.sending = N.unknown = true; if (!N.client) N.step = 0; else if (N.step === 2 && !N.q.size) N.step = 1; }
    // « sent » : la commande est partie sans réponse claire. Après un retour, elle ne repart pas toute seule.
    const stash = () => keepDraft('order', !N.done && (N.client || N.q.size) ? {step: N.step, client: N.client, q: [...N.q], date: N.date, time: N.time, note: N.note, sent: N.sending} : null);
    addEventListener('pagehide', stash);
    document.addEventListener('visibilitychange', stash);
    addEventListener('beforeunload', e => { if (N.sending && !N.unknown && !N.done) e.preventDefault(); });
    addEventListener('kitchen:worker-session-restored', () => { if ($('nMsg') && !N.unknown) $('nMsg').hidden = true; });
    const step = (p, q) => `<div class="vt-step"><button type="button" class="or-btn" data-d="-1" aria-label="${esc(t('remove', p.name))}">−</button><b>${q}</b><button type="button" class="or-btn" data-d="1" aria-label="${esc(t('add', p.name))}" ${q > 998 ? 'disabled' : ''}>+</button></div>`;
    const face = src => `<span class="vt-pic">${src ? `<img src="${esc(src)}" alt="" loading="lazy">` : ''}</span>`;
    const tile = p => { const q = N.q.get(p.id) || 0; return `<div class="or-card vt-prod ${q ? 'on' : ''}" data-p="${p.id}"><button type="button" class="vt-add" data-d="1" ${p.price === null || q > 998 ? 'disabled' : ''}>${face(p.image)}<strong>${esc(p.name)}</strong>${p.on === false ? `<small class="vt-low">${esc(t('l_off'))}</small>` : ''}<b class="${p.price === null ? 'vt-out' : ''}">${esc(p.price === null ? t('no_price') : money(p.price))}</b></button>${q ? step(p, q) : ''}</div>`; };
    // Ce qui ne se vend pas en ce moment passe après, mais reste possible pour une autre date.
    const late = p => p.price === null ? 2 : p.on === false ? 1 : 0;
    const shelves = () => { const M = new Map(); S.products.forEach(p => { if (!M.has(p.cat)) M.set(p.cat, []); M.get(p.cat).push(p); }); return [...M].map(([name, L]) => ({name, n: L.length, late: Math.min(...L.map(late)), image: (L.find(p => p.image && !late(p)) || L.find(p => p.image))?.image})).sort((a, b) => a.late - b.late || !a.image - !b.image || a.name.localeCompare(b.name, lang)); };
    const goods = () => {
        if (!N.find.trim() && N.cat === null) return `<h2 tabindex="-1">${esc(t('c_shelves'))}</h2><div class="vt-tiles">${shelves().map(s => `<button type="button" class="or-card vt-shelf" data-cat="${esc(s.name)}">${face(s.image)}<strong>${esc(s.name || t('c_others'))}</strong><small>${esc(t(s.n > 1 ? 'c_products' : 'c_product', s.n))}</small></button>`).join('')}</div>`;
        const L = S.products.filter(p => N.find.trim() ? finds(p.name + ' ' + p.base + ' ' + p.cat, N.find) : p.cat === N.cat).sort((a, b) => late(a) - late(b));
        return `<div class="vt-shelfbar"><button type="button" class="or-btn" id="nShelves">${icon('<path d="m15 18-6-6 6-6"/>', 20)}<span>${esc(t('l_all'))}</span></button><h2 tabindex="-1">${esc(N.find.trim() ? t('c_found', L.length) : N.cat || t('c_others'))}</h2></div>${L.length ? `<div class="vt-tiles">${L.map(tile).join('')}</div>` : `<div class="or-card">${emptyRow(t('none'))}</div>`}${L.some(p => p.price === null) ? `<p class="vt-foot-note">${esc(t('no_price_help'))}</p>` : ''}`;
    };
    const total = () => `<span>${esc(pieces(count()))}</span><b>${esc(money(sum()))}</b>`;
    const form = () => {
        const who = N.who.trim(), number = /^[\d\s+()./-]+$/.test(who), words = number ? [] : who.split(/\s+/), last = words.pop() || '';
        return `<form class="or-card vt-box" id="nNew" novalidate><h2>${esc(t('new_client'))}</h2><label class="vt-lab">${esc(t('phone'))}<input class="vt-in" name="phone" inputmode="tel" autocomplete="off" maxlength="25" value="${esc(number ? who : '')}"></label><div class="vt-g2"><label class="vt-lab">${esc(t('first'))}<input class="vt-in" name="first" autocomplete="off" maxlength="70" value="${esc(words.join(' '))}"></label><label class="vt-lab">${esc(t('last'))}<input class="vt-in" name="last" autocomplete="off" maxlength="70" value="${esc(last)}"></label></div><p class="vt-err" id="nErr" role="alert" hidden></p><button type="submit" class="or-btn or-btn-p vt-wide">${esc(t('add_client'))}</button></form>`;
    };
    const dayTile = d => { const [name, ...rest] = dayName(d).split(' '); return `<button type="button" class="or-btn" data-day="${d}" aria-pressed="${!N.other && d === N.date}"><strong>${esc(d === NEXT[0] ? t('c_today') : d === NEXT[1] ? t('c_tomorrow') : name)}</strong><small>${esc(rest.join(' '))}</small></button>`; };
    const gone = h => N.date === S.today && new Date(N.date + 'T' + h) < new Date();
    const hours = () => ['08:00', '09:00', '10:00', '11:00', '12:00', '14:00', '16:00', '17:00'].map(h => `<button type="button" class="or-btn" data-h="${h}" aria-pressed="${h === N.time}" ${gone(h) ? 'disabled' : ''}>${h}</button>`).join('');
    const steps = [
        () => N.client ? `<div class="or-card vt-box"><h2 tabindex="-1">${esc(t('chosen'))}</h2><div class="vt-line"><span><strong>${esc(N.client.name || t('no_client'))}</strong><small>${esc(N.client.phone)}</small></span><button type="button" class="or-btn" id="nChange">${esc(t('change_client'))}</button></div></div>`
            : `<div class="or-card vt-box"><h2 tabindex="-1">${esc(t('who'))}</h2>${search('nWho', t('find_client'), N.who)}<div id="nFound"><p class="vt-lead">${esc(t('find_help'))}</p></div></div><div id="nForm"></div>`,
        () => `<div class="vt-bar">${search('nFind', t('l_search'), N.find)}</div><div id="nRows">${goods()}</div>`,
        () => `<div class="or-card vt-box"><h2 tabindex="-1">${esc(t('day_label'))}</h2><div class="vt-days" id="nDays">${NEXT.map(dayTile).join('')}<button type="button" class="or-btn" data-day="other" aria-pressed="${N.other}"><strong>${esc(t('c_other_day'))}</strong></button></div><label class="vt-lab" ${N.other ? '' : 'hidden'}>${esc(t('c_other_day'))}<input type="date" class="vt-in" id="nDay" min="${S.today}" value="${N.date}"></label></div>
            <div class="or-card vt-box"><h2>${esc(t('hour_label'))}</h2><div class="vt-hours" id="nHours">${hours()}</div><label class="vt-lab">${esc(t('c_other_hour'))}<input type="time" class="vt-in" id="nTime" value="${N.time}"></label></div>
            <div class="or-card vt-box"><label class="vt-lab">${esc(t('note'))}<input class="vt-in" id="nNote" maxlength="500" value="${esc(N.note)}" placeholder="${esc(t('note_help'))}" autocomplete="off"></label></div>`];
    // La commande, toujours visible à côté.
    function ticket() {
        const L = [...N.q].map(([id, q]) => [byId.get(id), q]), al = [...new Set(L.flatMap(([p]) => p.al || []))], empty = L.filter(([p]) => !p.al);
        return `<h2>${esc(t('summary'))}</h2><div class="vt-tbody"><p class="vt-twho"><strong>${esc(N.client ? N.client.name || t('no_client') : t('c_no_client'))}</strong>${N.client ? `<small>${esc(N.client.phone)}</small>` : ''}${N.date && N.time ? `<small>${esc(dayName(N.date))}, ${esc(N.time)}</small>` : ''}</p>
            ${L.length ? L.map(([p, q]) => `<div class="vt-tline" data-l="${p.id}"><strong>${esc(p.name)}</strong><span>${esc(money(p.price * q))}</span>${step(p, q)}</div>`).join('') : `<p class="vt-lead">${esc(t('c_empty'))}</p>`}
            ${L.length ? `<p class="vt-tal"><strong>${esc(t('p_allergens'))}</strong> ${allergenList(al)}${empty.length ? `<small class="vt-low">${esc(t('c_al_empty', empty.map(([p]) => p.name).join(', ')))}</small>` : ''}<small>${esc(t('c_al_help'))}</small></p>` : ''}${N.step === 2 ? `<p class="vt-foot-note">${esc(t('pay_help'))}</p>` : ''}</div>
            <div class="vt-tfoot"><div class="vt-line" id="nTot">${total()}</div><button type="button" class="or-btn or-btn-p vt-wide" id="nNext" ${ready() && !(N.step === 2 && N.sending) ? '' : 'disabled'}>${esc(t(['next_products', 'next_when', 'save_order'][N.step]))}</button></div>`;
    }
    function draw(focus) {
        body.innerHTML = `${seg('nSteps', {0: t('step_client'), 1: t('step_products'), 2: t('step_when')}, String(N.step))}<div class="vt-order" data-step="${N.step}"><div id="nStep">${steps[N.step]()}</div><aside class="or-card vt-ticket"><div id="nTicket">${ticket()}</div><p class="vt-err" id="nMsg" role="alert" hidden></p></aside></div>`;
        if (N.unknown) warn(); else stash();
        if (N.step === 0 && !N.client) { if (N.who) lookup(); else open(false); }
        if (focus) { scrollTo(0, 0); body.querySelector(N.step === 0 && !N.client ? '#nWho' : '#nStep h2')?.focus({preventScroll: true}); }
    }
    const refresh = () => { $('nStep').inert = N.step === 2 && N.sending; const y = body.querySelector('.vt-tbody').scrollTop; $('nTicket').innerHTML = ticket(); body.querySelector('.vt-tbody').scrollTop = y; };
    // Nouveau client : le formulaire reprend ce qui a été tapé dans la recherche.
    function open(on) {
        if (N.touched || !$('nForm')) return;
        N.form = on;
        $('nForm').innerHTML = on ? form() : `<button type="button" class="or-btn vt-wide vt-gap" id="nAdd">${esc(t('new_client'))}</button>`;
    }
    const warn = () => { tell(t('order_unknown')); $('nMsg').insertAdjacentHTML('beforeend', ` <a href="${ROOT}/orders?from=${N.date}&to=${N.date}">${esc(t('order_check'))}</a><button type="button" class="or-btn vt-wide" id="nAgain">${esc(t('order_again'))}</button>`); };
    const tell = text => { const m = $('nMsg'); m.textContent = text; m.hidden = false; m.scrollIntoView({block: 'center'}); };
    // La page reste parfois ouverte toute la nuit : « Demain » doit rester demain.
    const born = new Date().toDateString(), stale = () => { if (N.sending || new Date().toDateString() === born) return false; N.done = true; stash(); location.reload(); return true; };
    document.addEventListener('visibilitychange', () => { if (!document.hidden) stale(); });
    const choose = c => { N.again = false; N.client = c; N.step = N.q.size && N.time ? 2 : 1; N.who = ''; N.touched = N.form = false; };
    let timer, turn = 0;
    async function lookup() {
        const q = N.who.trim(), box = $('nFound'), mine = ++turn;
        if (!box) return;
        open(false);
        if (q.length < 2 || (/^[\d\s+./-]+$/.test(q) && q.replace(/\D/g, '').length < 4)) { box.innerHTML = `<p class="vt-lead">${esc(t('find_help'))}</p>`; return; }
        box.innerHTML = `<p class="vt-lead">${esc(t('searching'))}</p>`;
        const r = await call('/ajax/vente/clients?q=' + encodeURIComponent(q));
        if (mine !== turn || !$('nFound')) return;
        $('nFound').innerHTML = !r.ok ? notice(t('clients_error'), 'or-notice-err') : r.clients.length ? `<div class="vt-clients">${r.clients.map(c => `<button type="button" class="or-btn" data-client='${esc(JSON.stringify(c))}'><strong>${esc(c.name || t('no_client'))}</strong><small>${esc(c.phone || t('no_phone'))}</small></button>`).join('')}</div>` : `<p class="vt-lead">${esc(t('c_nobody', q))}</p>`;
        if (r.ok && !r.clients.length) open(true);
    }
    body.addEventListener('input', e => {
        const id = e.target.id;
        if (['nDay', 'nTime', 'nNote'].includes(id)) N.again = false;
        if (id === 'nWho') { N.who = e.target.value; clearTimeout(timer); timer = setTimeout(lookup, 350); }
        else if (id === 'nFind') { N.find = e.target.value; $('nRows').innerHTML = goods(); }
        else if (id === 'nDay') { N.date = e.target.value; $('nHours').innerHTML = hours(); refresh(); }
        else if (e.target.closest('#nNew')) N.touched = true;
        else if (id === 'nTime') { N.time = e.target.value; body.querySelectorAll('[data-h]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.h === N.time))); refresh(); }
        else if (id === 'nNote') N.note = e.target.value;
    });
    body.addEventListener('submit', async e => {
        e.preventDefault();
        const f = e.target, err = $('nErr'), b = f.querySelector('[type=submit]'), d = Object.fromEntries(new FormData(f));
        if (!d.last.trim() || d.phone.replace(/\D/g, '').length < 8) { err.textContent = t('client_bad'); err.hidden = false; return; }
        b.disabled = true;
        const r = await call('/ajax/vente/clients', d);
        b.disabled = false;
        if (!r.ok) { err.textContent = t({client: 'client_bad', clients: 'clients_error'}[r.reason] || 'client_failed'); err.hidden = false; return; }
        choose(r.client);
        if (r.existing) snack(true, t('client_known', r.client.name));
        draw();
    });
    body.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        if (locked() && !b.closest('#nSteps') && b.id !== 'nAgain' && b.id !== 'nNext') return;
        if (b.dataset.d || b.dataset.h || b.dataset.day) N.again = false;
        if (b.dataset.client) { choose(JSON.parse(b.dataset.client)); draw(); }
        else if (b.id === 'nAdd') { clearTimeout(timer); turn++; open(true); $('nNew').querySelector(N.who.trim() ? 'input[value=""]' : 'input')?.focus(); }
        else if (b.dataset.cat !== undefined || b.id === 'nShelves') { N.cat = b.dataset.cat ?? null; N.find = $('nFind').value = ''; $('nRows').innerHTML = goods(); scrollTo(0, 0); $('nRows').querySelector('h2').focus({preventScroll: true}); }
        else if (b.dataset.day) { N.other = b.dataset.day === 'other'; if (!N.other) N.date = b.dataset.day; if (gone(N.time)) N.time = ''; draw(); body.querySelector(N.other ? '#nDay' : `[data-day="${N.date}"]`).focus({preventScroll: true}); }
        else if (b.id === 'nChange') { N.client = null; draw(); }
        else if (b.dataset.d) {
            const box = b.closest('[data-p],[data-l]'), id = +(box.dataset.p || box.dataset.l), where = box.dataset.p ? `[data-p="${id}"]` : `[data-l="${id}"]`, big = b.classList.contains('vt-add');
            const q = (N.q.get(id) || 0) + +b.dataset.d;
            q > 0 ? N.q.set(id, q) : N.q.delete(id);
            const shown = body.querySelector(`[data-p="${id}"]`);
            if (shown) shown.outerHTML = tile(byId.get(id));
            refresh();
            (body.querySelector(`${where} ${big ? '.vt-add' : `.vt-step [data-d="${b.dataset.d}"]`}`) || body.querySelector(`${where} .vt-add`) || $('nNext')).focus({preventScroll: true});
            if (big) body.querySelector(`[data-l="${id}"]`)?.scrollIntoView({block: 'nearest'});
        }
        else if (b.dataset.h) { N.time = b.dataset.h; $('nTime').value = N.time; press(b.parentElement, b); refresh(); }
        else if (b.closest('#nSteps')) { const to = +b.dataset.k; if (to === N.step || (N.sending && !N.unknown)) return; if (to > 0 && !N.client) return tell(t('order_client')); if (to > 1 && !count()) return tell(t('order_lines')); N.step = to; draw(); }
        else if (b.id === 'nNext') { if (N.sending && !N.unknown) return; if (N.step < 2) { N.step++; draw(); } else save(); }
        else if (b.id === 'nAgain') { N.done = true; stash(); location.reload(); }
    });
    async function save() {
        const at = new Date(N.date + 'T' + N.time);
        if (N.sending || stale()) return;
        if (!N.time || N.date < S.today || (N.date === S.today && at < new Date())) return tell(t('order_when'));
        N.sending = true; stash(); refresh();
        const r = await call('/ajax/vente/orders', {client: N.client.id, date: N.date, time: N.time, comment: N.note, total: sum(), again: N.again === true, lines: [...N.q].map(([id, q]) => ({id, q}))});
        if (r.ok) {
            N.done = true; stash();
            body.innerHTML = `<div class="or-card vt-soon"><strong>${esc(t('order_ok'))}</strong><span>${r.id ? esc(t('number', r.id)) : ''}</span><div class="vt-g2 vt-wide"><button type="button" class="or-btn" id="nAgain">${esc(t('order_again'))}</button><a class="or-btn or-btn-p" href="${ROOT}/vente/pickup">${esc(t('order_see'))}</a></div></div>`;
            scrollTo(0, 0);
            return;
        }
        if (r.reason === 'shift') { N.sending = false; stash(); refresh(); tell(t('order_shift')); shiftNeeded(); return; }
        // Résultat inconnu : pas de second envoi sans regarder la liste.
        const known = {twice: 'order_twice', when: 'order_when', lines: 'order_lines', client: 'order_client', price: 'order_price', price_changed: 'order_price_changed', catalog: 'catalog_error', clients: 'clients_error', order_refused: 'order_refused'}[r.reason];
        N.sending = N.unknown = !known; N.again = r.reason === 'twice'; stash(); refresh();
        known ? tell(t(known)) : warn();
    }
    body.addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);
    draw();
}

/* ---------- fiche produit ---------- */
const two = (k, a, b) => t(k).replace('{a}', a).replace('{b}', b);
const monthDay = md => new Intl.DateTimeFormat(lang, {day: 'numeric', month: 'long'}).format(day('2024-' + md)).replace(/^1 /, lang === 'fr' ? '1er ' : '1 ');
const dates = x => two('o_from_to', monthDay(x.from), monthDay(x.to));

/* ---------- liste des produits ---------- */
function products() {
    if (S.products === null) { body.innerHTML = failure(t('catalog_error')); return; }
    // La recherche est dans l'adresse : elle est encore là en revenant d'une fiche.
    const U = new URLSearchParams(location.search), V = {q: U.get('q') || '', cat: U.get('cat') || ''}, offers = {promos: {}, bundles: {}};
    const cats = [...new Set(S.products.map(p => p.cat).filter(Boolean))].sort((a, b) => a.localeCompare(b, lang));
    if (!cats.includes(V.cat)) V.cat = '';
    body.innerHTML = `<div class="vt-bar"><div class="vt-find">${search('lFind', t('l_search'), V.q)}<select class="vt-in" id="lCat" aria-label="${esc(t('l_shelf'))}"><option value="">${esc(t('l_all'))}</option>${cats.map(c => `<option ${c === V.cat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div></div><div class="or-card vt-list" id="lList"></div>`;
    const when = p => { const L = (p.periods || []).filter(x => x.on); return L.some(x => !x.from) ? t('l_always') : L.map(x => x.from ? dates(x) : x.name).join(', '); };
    const tags = p => { const label = (k, name) => `<span class="vt-tag ${k}">${esc(name || t(k))}</span>`;
        return (p.id in offers.promos ? label('o_promo', offers.promos[p.id]) : '') + (p.id in offers.bundles ? label('o_bundle', offers.bundles[p.id]) : p.bundle ? label('o_bundle') : '') + (p.menu && !p.bundle ? label('o_menu') : ''); };
    function draw() {
        const rows = S.products.filter(p => (!V.cat || p.cat === V.cat) && finds(p.name + ' ' + p.base, V.q));
        $('lList').innerHTML = rows.map(p => `<a class="vt-row vt-prow" href="${ROOT}/vente/products/${p.id}"><span class="vt-thumb">${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy">` : ''}</span><span><strong>${esc(p.name)}</strong><small>${esc(p.cat)}</small></span><span>${esc(when(p))}</span><span class="vt-tags">${tags(p)}</span><strong class="r">${esc(p.price == null ? t('no_price') : money(p.price))}</strong></a>`).join('') || emptyRow(t('none'));
        const u = new URLSearchParams(Object.entries(V).filter(([, v]) => v));
        history.replaceState(history.state, '', location.pathname + (u.size ? '?' + u : ''));
    }
    $('lFind').oninput = e => { V.q = e.target.value; draw(); };
    $('lCat').onchange = e => { V.cat = e.target.value; draw(); };
    $('lList').addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);
    draw();
    call('/ajax/vente/offers').then(r => { if (r.ok) { offers.promos = r.promos; offers.bundles = r.bundles; draw(); } });
}

function product() {
    const p = S.product, al = /\/vente\/allergens$/.test(document.referrer.split(/[?#]/)[0]);
    const href = ROOT + (al ? '/vente/allergens' : '/vente/products');
    const back = `<a class="or-btn vt-back" id="pBack" href="${href}">${icon('<path d="m15 18-6-6 6-6"/>', 20)}<span>${esc(t(al ? 'p_back_al' : 'p_back'))}</span></a>`;
    if (!p) { body.innerHTML = back + (p === null ? failure(t('p_error')) : notice(t('p_none'))); }
    else {
        const also = p.bundle ? notice(t('al_menu')) : p.menu ? notice(t('p_al_menu')) : '';
        const box = (title, html) => `<section class="or-card vt-box"><h2>${esc(title)}</h2>${html}</section>`;
        // Espaces insécables : le « ? » ne passe jamais seul à la ligne.
        const quote = s => lang === 'nl' ? `‘${s}’` : `« ${s} »`.replace(/ (?=[?!»:])|(?<=«) /g, '\u00a0');
        const L = p.periods || [], on = L.filter(x => x.on), next = L.map(x => x.next).filter(Boolean).sort()[0];
        const period = on.some(x => !x.from) ? t('o_always') : on.length ? t('o_until', monthDay(on[0].to)) : next ? t('o_back', monthDay(next.slice(5))) : t(L.length ? 'o_off' : 'l_none');
        // Une vente en quatre temps : une question ouverte, l'avantage, une chose de plus, une question qui conclut.
        const menu = p.menu && !p.bundle, sweet = p.family === 'morning' ? 'sweet' : 'meal';
        const steps = [['ask', [t('s_ask_' + p.family)]],
            ['good', [p.info, on.length && on.every(x => x.from) ? t('s_season', monthDay(on[0].to).replace(' ', '\u00a0')) : ''].filter(Boolean)],
            ['more', menu ? [1, 2, 3].map(n => t(`o_${sweet}_${n}`)) : [t('s_more_' + p.family)]],
            ['close', [t('s_close_' + p.family)]]].filter(([, says]) => says.length);
        const off = ([type, v]) => type === 'FREE' || type === 'PERCENTAGE_DISCOUNT' && v === 100 ? t('o_free') : v === null ? '' : type === 'PERCENTAGE_DISCOUNT' ? t('o_win_less', `${num(v)} %`) : type === 'FIXED_PRICE' ? t('o_price_at', money(v)) : type === 'FIXED_AMOUNT_DISCOUNT' ? t('o_win_less', money(v)) : '';
        // Pour quelqu'un qui remplace un jour : la promotion en une phrase, puis quoi dire, quoi donner et combien demander.
        const count = (i, n = i.q) => i.part ? `${num(n)} ${t(`part_${i.part}${n > 1 ? 's' : ''}`)}` : num(n);
        const read = d => { const i = d.items[0], full = money(d.full), pay = money(d.pay);
            if (d.items.length > 1) return {title: t('o_t_set', pay), say: two('o_say_set', pay, full)};
            // « 5 pour le prix de 4 » seulement si le prix demandé est bien celui de 4.
            const paid = i.q - i.extra, free = i.extra > 0 && paid > 0 && d.gift && off(d.gift) === t('o_free') && Math.abs(d.full * paid / i.q - d.pay) < .005;
            return free ? {title: two('o_t_free', count(i), num(paid)), say: two(i.part ? 'o_say_free_part' : 'o_say_free', num(i.q), num(paid)).replace('{c}', count(i, i.extra))}
                : {title: two('o_t_price', count(i), pay), say: t('o_say_price', count(i)).replace('{a}', pay).replace('{b}', full)}; };
        const line = (k, value, more = '', kind = '') => `<div class="${kind}"><dt>${esc(t(k))}</dt><dd>${[value].flat().map(v => `<strong>${esc(v)}</strong>`).join('')}${more ? `<small>${esc(more)}</small>` : ''}</dd></div>`;
        const deal = (x, kind) => { const d = x.deal, r = d && read(d), only = [...x.hours.map(h => two('o_hours', ...h)), x.min ? t('o_min', money(x.min)) : ''].filter(Boolean);
            const lines = (only.length ? line('o_only', only) : '') + (d ? line('o_say', quote(r.say)) + line('o_give', d.items.map(i => `${count(i)} ${i.part ? (d.items.length === 1 && /^(tarte|taart)/i.test(p.shelf || '') ? t('o_of_tart') : '') : '× '}${d.items.length > 1 ? i.name : p.name}`)) + line('o_pays', money(d.pay), t('o_instead', money(d.full)), 'pay') : '');
            return `<section class="vt-deal ${kind}"><span>${esc(t(kind))}${x.name ? `${lang === 'nl' ? '' : ' '}: ${esc(x.name)}` : ''}</span><h2>${esc(d ? r.title : x.off ? off(x.off) : x.name || t(kind))}</h2>${lines ? `<dl class="vt-do">${lines}</dl>` : ''}</section>`; };
        call(`/ajax/vente/products/${p.id}/offers`).then(r => {
            const check = [!(r.ok && r.promos.sure) && !r.promos?.rows.length && 'o_promo', !p.bundle && !(r.ok && r.bundles.sure) && !r.bundles?.rows.length && 'o_bundle'].filter(Boolean);
            $('oDeals').innerHTML = (r.ok ? r.promos.rows.map(x => deal(x, 'o_promo')).join('') + r.bundles.rows.map(x => deal(x, 'o_bundle')).join('') : '') + (check.length ? `<p class="vt-lead">${esc(check.map(k => `${t(k)} : ${t('o_check').toLowerCase()}`).join(', '))}</p>` : '');
            // La question qui conclut reprend l'offre : « Je vous en mets 5 ? ».
            const own = r.ok && r.promos.rows.find(x => x.deal?.items.length === 1 && !x.deal.items[0].part);
            if (own) $('sClose').textContent = quote(t('s_close_deal', num(own.deal.items[0].q)));
            // Une promotion en quarts : le prix du haut est celui de la pièce entière, on le dit.
            if (r.ok && r.promos.rows.some(x => x.deal?.items.some(i => i.part)) && p.price != null) body.querySelector('.vt-price').insertAdjacentHTML('beforeend', `<small>${esc(t('o_whole'))}</small>`);
            body.querySelector('.vt-sheet').classList.toggle('plain', !body.querySelector('.vt-deal'));
        });
        body.innerHTML = `${back}
            <div class="or-card vt-sheet"><div class="vt-face">${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.name)}">` : `<span>${esc(t('p_no_photo'))}</span>`}</div>
            <div><div class="vt-title"><h1>${esc(p.name)}</h1><p class="vt-price">${esc(p.price == null ? t('no_price') : money(p.price))}</p></div>
            <p class="vt-when ${on.length ? 'yes' : ''}">${esc(period)}</p>${p.bundle ? `<p class="vt-lead">${esc(t('o_is_bundle'))}</p>` : ''}
            <div id="oDeals" class="vt-deals" aria-live="polite"><p class="vt-lead">${esc(t('o_wait'))}</p></div></div></div>
            <section class="vt-sell"><h2>${esc(t('s_title'))}</h2><div class="vt-steps">${steps.map(([k, says], i) => `<div class="or-card"><h3>${i + 1}. ${esc(t('s_' + k))}</h3>${says.map(s => `<p ${k === 'close' ? 'id="sClose"' : ''}>${esc(quote(s))}</p>`).join('')}</div>`).join('')}</div></section>
            ${p.with.length ? `<section class="vt-sell"><h2>${esc(t('s_with'))}</h2><div class="vt-withs">${p.with.map(w => `<a class="or-card vt-prod" href="${ROOT}/vente/products/${w.id}"><span class="vt-pic">${w.image ? `<img src="${esc(w.image)}" alt="">` : CUP}</span><strong>${esc(w.name)}</strong><b>${esc(money(w.price))}</b></a>`).join('')}</div></section>` : ''}
            <div class="vt-g2">${box(t('p_allergens'), (p.al ? `<ul class="vt-has" style="--n:${p.al.length === 1 ? 1 : p.al.length % 2 ? 3 : 2}">${p.al.map(a => `<li>${allergenIcon(a)}${esc(allergenName(a))}</li>`).join('')}</ul>${also}${notice(t('p_al_help'))}` : notice(t('p_al_empty'), 'or-notice-err') + also) + `<p class="vt-foot-note">${esc(t('al_trace'))}</p>`)}
            ${box(t('p_comp'), p.comp.length ? `<ul class="vt-comp">${p.comp.map(x => `<li><strong>${esc(x.name)}</strong>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</li>`).join('')}</ul>` : notice(t('p_no_comp'), 'or-notice-err'))}</div>`;
        body.querySelectorAll('.vt-withs img').forEach(i => i.onerror = () => i.remove());
        const img = body.querySelector('.vt-face img');
        if (img) img.onerror = () => { img.parentElement.innerHTML = `<span>${esc(t('p_no_photo'))}</span>`; };
    }
    // Revenir en arrière garde la recherche et l'endroit dans la liste.
    $('pBack').onclick = e => { if (document.referrer.split(/[?#]/)[0] === new URL(href, location.href).href && history.length > 1) { e.preventDefault(); history.back(); } };
}

/* ---------- poubelle ---------- */
const logKey = () => `kitchen-vente-waste:${S.shop}:${S.today}`;
const readLog = () => { try { const x = JSON.parse(localStorage.getItem(logKey())); return Array.isArray(x) ? x : []; } catch (_) { return []; } };
function addLog(entry) {
    try {
        Object.keys(localStorage).filter(k => k.startsWith('kitchen-vente-waste:') && k !== logKey()).forEach(k => localStorage.removeItem(k));
        const L = readLog();
        if (!L.some(x => x.request === entry.request)) localStorage.setItem(logKey(), JSON.stringify([entry, ...L].slice(0, 200)));
    } catch (_) { /* tablette sans mémoire : l'encodage est quand même fait */ }
}
const REASONS = ['expiration', 'damage', 'quality', 'tasting', 'other_waste'];
const hex = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
const uuid = () => { const h = hex(); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20)}`; };
async function jpeg(file) {
    if (file.size > 20971520 || !file.type.startsWith('image/')) throw Error();
    const image = await createImageBitmap(file), ratio = Math.min(1, 1600 / Math.max(image.width, image.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(image.width * ratio)); c.height = Math.max(1, Math.round(image.height * ratio));
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(image, 0, 0, c.width, c.height); image.close();
    return c.toDataURL('image/jpeg', .85);
}
function waste() {
    const pendingKey = `kitchen-vente-pending:${S.shop}`;
    const W = {tab: 'add', sheet: null, items: new Map(), find: '', busy: false, shift: S.shift, gone: []};
    let pending = null;
    try { pending = JSON.parse(sessionStorage.getItem(pendingKey)); } catch (_) { /* rien en attente */ }
    const keep = () => { try { pending ? sessionStorage.setItem(pendingKey, JSON.stringify(pending)) : sessionStorage.removeItem(pendingKey); } catch (_) { /* reste en mémoire */ } };
    addEventListener('beforeunload', e => { if (W.busy) e.preventDefault(); });
    for (const [id, x] of readDraft('waste') || []) if (x.uid !== pending?.entry.uid) W.items.set(id, {...x, error: '', photo: x.photo && {...x.photo, id: hex(), sent: false}});
    // Gardé à chaque geste : Android peut fermer l'onglet pendant la photo, sans prévenir.
    const stash = () => { const L = [...W.items]; keepDraft('waste', L.length ? L : null, L.map(([id, x]) => [id, {...x, photo: null}])); };
    addEventListener('pagehide', stash);
    addEventListener('kitchen:worker-session-restored', () => { W.shift = true; S.worker = ''; W.items.forEach(x => { x.photo && (x.photo.id = hex(), x.photo.sent = false); }); load(); });
    const stock = p => Math.floor(Number(p.stock_quantity) + 1e-6);
    const weighted = p => p.unit === 'kg' || Number(p.is_divisible) === 1 || Number(p.is_piece_based) === 0;
    const usable = p => p.supported && !weighted(p) && stock(p) > 0;
    const nameOf = (id, name) => W.sheet?.products.find(p => p.id_product === id)?.name || name;
    const product = id => W.sheet.products.find(p => p.id_product === id);
    const block = () => { const s = W.sheet;
        if (!W.shift) return 'w_shift';
        if (s.scope_conflict) return 'w_scope';
        if (s.late_closing || s.opening_blocker || s.date !== s.today) return 'w_previous';
        if (s.stock_check?.required && s.stock_check?.can_count) return 'w_count';
        if (s.status === 'NOT_OPEN') return 'w_not_open';
        return s.status !== 'OPEN' || s.read_only ? 'w_closed' : ''; };
    async function load(silent) {
        if (!silent) body.innerHTML = `<p class="vt-lead" role="status">${esc(t('w_loading'))}</p>`;
        const r = await call('/production-day/data');
        if (r.ok && Array.isArray(r.data?.products)) { W.sheet = r.data; if (r.data.today) S.today = r.data.today; for (const [id, x] of W.items) { const p = product(id); if (!p || !usable(p)) { W.gone.push(nameOf(id, x.name)); W.items.delete(id); } else if (x.q > stock(p)) { x.q = stock(p); x.error = t('w_changed'); } } if (!silent) draw(); return true; }
        if (!silent) stuck(t(W.items.size ? 'w_partial' : 'w_error'));
        return false;
    }
    // Rien n'est perdu : les articles et leurs photos restent, on recharge seulement le stock.
    const stuck = text => { body.innerHTML = `${notice(text, 'or-notice-err')}<button type="button" class="or-btn" id="wAgain">${esc(t('retry'))}</button>`; };
    const missing = () => { const L = [...W.items.values()], n = L.filter(x => !x.photo).length;
        if (!L.length) return t('w_nothing');
        if (L.some(x => !x.reason)) return t('w_miss_reason');
        if (L.some(x => x.reason === 'other_waste' && !x.note.trim())) return t('w_miss_note');
        return n ? t(n > 1 ? 'w_miss_photos' : 'w_miss_photo', n) : ''; };
    const row = p => { const x = W.items.get(p.id_product), q = x?.q || 0, n = stock(p), id = p.id_product, img = p.webshop_image?.url;
        return `<div class="vt-wrow ${x ? 'on' : ''}" data-w="${id}"><div class="vt-wtop"><span class="vt-thumb">${typeof img === 'string' && /^https?:/.test(img) ? `<img src="${esc(img)}" alt="" loading="lazy">` : ''}</span><span><strong>${esc(p.name)}</strong><small>${esc(t('left', num(n)))}</small></span><div class="vt-step"><button type="button" class="or-btn" data-d="-1" aria-label="${esc(t('remove', p.name))}" ${q ? '' : 'disabled'}>−</button><b>${q}</b><button type="button" class="or-btn" data-d="1" aria-label="${esc(t('add', p.name))}" ${q < n ? '' : 'disabled'}>+</button></div><button type="button" class="or-btn" data-d="all" ${q < n ? '' : 'disabled'}>${esc(t('w_all'))}</button></div>${x ? `<div class="or-seg vt-reasons">${REASONS.map(k => `<button type="button" data-r="${k}" aria-pressed="${x.reason === k}">${esc(t('r_' + k))}</button>`).join('')}</div>${x.reason === 'other_waste' ? `<input class="vt-in" data-note maxlength="500" placeholder="${esc(t('w_note'))}" aria-label="${esc(t('w_note'))}" value="${esc(x.note)}">` : ''}<div class="vt-photo">${x.photo ? `<span class="vt-shot"><img src="${x.photo.src}" alt="">${esc(t('w_photo_ok'))}</span><label class="or-btn">${CAMERA}${esc(t('w_photo_again'))}<input type="file" accept="image/*" capture="environment" data-shot></label>` : `<label class="or-btn or-btn-s">${CAMERA}${esc(t('w_photo'))}<input type="file" accept="image/*" capture="environment" data-shot></label><label class="or-btn">${esc(t('w_gallery'))}<input type="file" accept="image/*" data-shot></label>`}</div>${x.error ? `<p class="vt-err" role="alert">${esc(x.error)}</p>` : ''}` : ''}</div>`; };
    const list = () => { const q = flat(W.find.trim()); return W.sheet.products.filter(p => usable(p) && (!q || flat(p.name).includes(q))).sort((a, b) => W.items.has(b.id_product) - W.items.has(a.id_product) || a.name.localeCompare(b.name, lang)).map(row).join('') || emptyRow(t(q ? 'none' : 'w_empty')); };
    const foot = () => { const m = missing(), n = [...W.items.values()].reduce((a, x) => a + x.q, 0); return `<div><strong>${esc(pieces(n))}</strong><small class="${m ? 'vt-low' : 'vt-ok'}">${esc(W.busy ? t('w_saving') : m || t('w_ready'))}</small></div><button type="button" class="or-btn" id="wNext" ${W.busy || ![...W.items.values()].some(x => !x.photo) ? 'disabled' : ''}>${CAMERA}${esc(t('w_next'))}</button><button type="button" class="or-btn or-btn-p" id="wSave" ${m || W.busy || pending ? 'disabled' : ''}>${esc(t('w_save'))}</button>`; };
    const pendingBox = () => pending ? `<div class="or-card vt-box">${notice(`${nameOf(pending.entry.id, pending.entry.name)} : ${t('w_unknown')}`, 'or-notice-err')}<button type="button" class="or-btn or-btn-p" id="wRetry" ${W.busy ? 'disabled' : ''}>${esc(t('retry'))}</button></div>` : '';
    function draw() {
        const L = readLog(), n = L.reduce((a, x) => a + Number(x.quantity), 0), tabs = seg('wTab', {add: t('w_add'), done: `${t('w_done')} (${num(n)})`}, W.tab);
        if (W.tab === 'done') {
            body.innerHTML = `${tabs}<p class="vt-lead vt-gap">${esc(t('w_log'))}</p>` + (L.length ? `<div class="vt-g2"><div class="or-card vt-stat"><b>${esc(num(n))}</b><span>${esc(t('w_total'))}</span></div><div class="or-card vt-stat"><b>${L.length}</b><span>${esc(t('w_products'))}</span></div></div><div class="vt-shots">${L.map((x, i) => `<button type="button" class="or-card vt-card" data-see="${i}" aria-label="${esc(t('w_see', nameOf(x.id, x.name)))}"><img src="${ROOT}/vente/photo/${esc(x.photo)}" alt="" loading="lazy"><strong>${esc(nameOf(x.id, x.name))}</strong><span>${esc(pieces(Number(x.quantity)))}, ${esc(t('r_' + x.reason).toLowerCase())}</span><span>${esc(when(x))}</span></button>`).join('')}</div>` : `<div class="or-card">${emptyRow(t('w_log_empty'))}</div>`);
            body.querySelectorAll('.vt-card img').forEach(i => i.onerror = () => i.classList.add('gone'));
            return;
        }
        const why = block();
        const gone = W.gone.length ? notice(t('w_gone', W.gone.join(', ')), 'or-notice-err') : '';
        W.gone = [];
        body.innerHTML = tabs + gone + pendingBox() + (why ? `<div class="or-card vt-soon"><span>${esc(t(why))}</span>${why === 'w_shift' ? `<button type="button" class="or-btn or-btn-p" id="wLogin">${esc(t('w_login'))}</button>` : `<button type="button" class="or-btn" id="wAgain">${esc(t('retry'))}</button>`}</div>`
            : `<div class="vt-bar">${search('wFind', t('search'), W.find)}</div><div class="or-card vt-list" id="wRows">${list()}</div>${W.sheet.products.some(p => weighted(p) && Number(p.stock_quantity) > 0) ? `<p class="vt-foot-note">${esc(t('w_weight'))}</p>` : ''}<div class="or-card vt-foot vt-wfoot" id="wFoot">${foot()}</div>`);
    }
    const when = x => t('w_by', x.by || '–').replace('{h}', new Date(x.at).toLocaleTimeString(lang, {hour: '2-digit', minute: '2-digit'}));
    const update = id => { stash(); const el = body.querySelector(`[data-w="${id}"]`); if (el) el.outerHTML = row(product(id)); $('wFoot').innerHTML = foot(); };
    body.addEventListener('input', e => {
        if (e.target.id === 'wFind') { W.find = e.target.value; $('wRows').innerHTML = list(); }
        else if (e.target.dataset.note !== undefined) { W.items.get(+e.target.closest('[data-w]').dataset.w).note = e.target.value; stash(); $('wFoot').innerHTML = foot(); }
    });
    body.addEventListener('change', async e => {
        if (e.target.dataset.shot === undefined || !e.target.files[0]) return;
        const id = +e.target.closest('[data-w]').dataset.w, x = W.items.get(id), file = e.target.files[0];
        if (!x || W.busy) return;
        try { x.photo = {id: hex(), src: await jpeg(file), sent: false}; x.error = ''; } catch (_) { x.error = t('w_photo_bad'); }
        if (W.items.get(id) === x) { update(id); body.querySelector(`[data-w="${id}"] [data-shot]`)?.focus({preventScroll: true}); }
    });
    body.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        const box = b.closest('[data-w]'), id = box && +box.dataset.w;
        if (b.dataset.see !== undefined) return see(readLog()[+b.dataset.see], b);
        if (W.busy) return;
        if (b.closest('#wTab')) { W.tab = b.dataset.k; if (W.sheet) draw(); scrollTo(0, 0); }
        else if (b.id === 'wLogin' && (W.items.size || pending)) shiftNeeded();
        else if (b.id === 'wLogin') document.querySelector('#tabletWorkerStatus [data-shift-action]').click();
        else if (b.id === 'wAgain') load();
        else if (b.id === 'wRetry') retry();
        else if (b.id === 'wSave') save();
        else if (b.id === 'wNext') { const next = [...W.items].find(([, x]) => !x.photo); if (!next) return; if (W.find) { W.find = ''; draw(); } const el = body.querySelector(`[data-w="${next[0]}"]`); el.scrollIntoView({block: 'center'}); el.querySelector('[data-shot]').click(); }
        else if (b.dataset.d) {
            const n = stock(product(id)), old = W.items.get(id), q = b.dataset.d === 'all' ? n : Math.max(0, Math.min(n, (old?.q || 0) + +b.dataset.d));
            q ? W.items.set(id, {uid: hex(), reason: null, note: '', photo: null, ...old, error: '', q, name: product(id).name}) : W.items.delete(id);
            update(id);
            (body.querySelector(`[data-w="${id}"] [data-d="${b.dataset.d}"]:not([disabled])`) || body.querySelector(`[data-w="${id}"] [data-d]:not([disabled])`))?.focus({preventScroll: true});
        }
        else if (b.dataset.r) { W.items.get(id).reason = b.dataset.r; update(id); (body.querySelector(`[data-w="${id}"] [data-note]`) || body.querySelector(`[data-w="${id}"] [data-r="${b.dataset.r}"]`)).focus({preventScroll: true}); }
    });
    function see(x, opener) {
        drawer(nameOf(x.id, x.name), `${pieces(Number(x.quantity))}, ${t('r_' + x.reason).toLowerCase()} · ${when(x)}`, `<img class="vt-big" src="${ROOT}/vente/photo/${esc(x.photo)}" alt="${esc(x.name)}">${x.note ? notice(x.note) : ''}`, '', opener);
        const i = drawerBox.querySelector('.vt-big'); i.onerror = () => { i.outerHTML = notice(t('w_photo_gone')); };
    }
    /* L'article en route quitte la liste ; il n'y revient que si le serveur l'a clairement refusé. */
    function giveBack(id, x) { if (!W.items.has(id)) W.items.set(id, x); stash(); }
    /* Une demande partie sans réponse claire est renvoyée à l'identique : le stock ne baisse pas deux fois. */
    async function sendPending(again) {
        const r = await call('/ajax/vente/waste', pending.payload);
        if (r.ok) { if (pending.payload.date === S.today) addLog({...pending.entry, by: again ? pending.entry.by : r.worker || pending.entry.by}); if (r.worker) S.worker = r.worker; pending = null; keep(); return 'ok'; }
        // Au second envoi, « personne au service » ne dit rien du premier : on garde la même demande.
        if (again && r.status === 403) return 'shift';
        if ([400, 403, 409, 413, 422].includes(r.status)) { pending = null; keep(); return r.status === 403 ? 'shift' : r.status === 409 ? 'changed' : /PHOTO/.test(r.reason || '') ? 'photo' : 'refused'; }
        return 'unknown';
    }
    async function retry() {
        W.busy = true; draw();
        const old = pending.entry, n = Number(old.quantity), end = await sendPending(true);
        W.busy = false;
        if (end === 'ok') snack(true, t(n > 1 ? 'w_ok' : 'w_ok_one', pieces(n)));
        else if (!pending) giveBack(old.id, {uid: hex(), q: n, reason: old.reason, note: old.note, photo: null, error: '', name: old.name});
        if (end !== 'ok' && end !== 'unknown') snack(false, t(end === 'shift' ? 'need_shift' : end === 'changed' ? 'w_changed' : 'w_refused'));
        if (end === 'shift') { W.shift = false; shiftNeeded(); }
        await load();
    }
    async function save() {
        W.busy = true; let all = true; W.items.forEach(x => { x.error = ''; }); $('wFoot').innerHTML = foot(); $('wRows').inert = true;
        let done = 0, stop = '', lost = false;
        // Un article après l'autre : chaque enregistrement change la version de la journée.
        for (const id of [...W.items.keys()]) {
            const x = W.items.get(id), p = product(id);
            if (!x || !p || x.error) { all = false; continue; }
            if (!x.photo.sent) {
                const r = await call('/production-day/photos', {id_product: id, upload_id: x.photo.id, base64: x.photo.src.split(',')[1]});
                if (!r.ok || r.data?.id !== x.photo.id) { if (r.status === 403) { stop = 'shift'; break; } x.error = t('w_photo_failed'); if (!r.status) { stop = 'photo'; break; } continue; }
                x.photo.sent = true;
            }
            const s = W.sheet, request = uuid();
            pending = {payload: {...(s.wizard_version === 2 ? {workflow_version: 2} : {}), sector_id: s.sector_id ?? null, date: s.date, expected_revision: s.revision, request_id: request,
                line: {id_product: id, expected_stock: String(p.in_stock), expected_initialized_at: p.inventory_initialized_at, expected_movement_id: String(p.last_movement_id), quantity: String(x.q), reason: x.reason, comment: x.reason === 'other_waste' ? x.note.trim() : '', photo: x.photo.id}},
                entry: {request, uid: x.uid, at: Date.now(), id, name: p.name, quantity: String(x.q), reason: x.reason, note: x.reason === 'other_waste' ? x.note.trim() : '', by: S.worker, photo: x.photo.id}};
            keep(); W.items.delete(id); stash();
            const end = await sendPending();
            if (end !== 'ok' && end !== 'unknown') giveBack(id, x);
            if (end === 'ok') done += x.q;
            else if (end === 'unknown') { stop = 'unknown'; break; }
            else if (end === 'shift') { stop = 'shift'; break; }
            else { x.error = t({changed: 'w_changed', photo: 'w_photo_failed'}[end] || 'w_refused'); if (end === 'photo') { x.photo.id = hex(); x.photo.sent = false; } }
            if (!await load(true)) { lost = true; break; }
        }
        W.busy = false;
        if (done) snack(true, t(done > 1 ? 'w_ok' : 'w_ok_one', pieces(done)));
        if (stop === 'shift') { W.shift = false; shiftNeeded(); }
        if (lost) { scrollTo(0, 0); return stuck(t('w_partial')); }
        if (all && !W.items.size && !W.gone.length && !pending) W.tab = 'done';
        draw(); scrollTo(0, 0);
    }
    load();
}

/* ---------- fin de service ---------- */
function end() {
    const n = readLog().reduce((a, x) => a + Number(x.quantity), 0);
    let left = (readDraft('waste') || []).map(([, x]) => x.name);
    try { const p = JSON.parse(sessionStorage.getItem(`kitchen-vente-pending:${S.shop}`)); if (p) left.push(p.entry.name); } catch (_) { /* rien */ }
    if (!S.worker) { body.innerHTML = `<div class="or-card vt-soon"><span>${esc(t('e_nobody'))}</span><button type="button" class="or-btn or-btn-p" id="eLogin">${esc(t('w_login'))}</button></div>`; $('eLogin').onclick = () => document.querySelector('#tabletWorkerStatus [data-shift-action]').click(); return; }
    body.innerHTML = `<p class="vt-lead">${esc(S.worker)}, ${esc(dayName(S.today).toLowerCase())}</p><div class="or-card vt-box"><h2>${esc(t('e_waste'))}</h2><p>${esc(t(n > 1 ? 'e_waste_text' : 'e_waste_one', pieces(n)))}</p>${left.length ? notice(t('e_left', left.join(', ')), 'or-notice-err') : ''}<a class="or-btn vt-wide" href="${ROOT}/vente/waste">${esc(t('e_throw'))}</a></div><p class="vt-foot-note">${esc(t('e_hours'))}</p><button type="button" class="or-btn or-btn-p vt-wide" id="eEnd">${esc(t('e_finish'))}</button><p class="vt-err" id="eMsg" role="alert" hidden></p>`;
    $('eEnd').onclick = async e => {
        e.target.disabled = true;
        const r = await call('/ajax/tablet-worker/stop', {});
        if (r.ok) { keepDraft('order', null); return location.assign(ROOT + '/vente/pickup'); }
        e.target.disabled = false; $('eMsg').textContent = t('e_failed'); $('eMsg').hidden = false;
    };
}

PAGES[host.dataset.page]();
})();
