/* Commandes à venir (/orders) : filtres par catégorie et produit, vue par
   commande et vue par produit, sur les commandes de la période déjà chargées
   (voir OrderRangeBook.php). La période, elle, passe par le serveur. */
(function () {
    'use strict';
    const root = document.getElementById('or');
    const dataEl = document.getElementById('orData');
    if (!root || !dataEl) return;

    const B = JSON.parse(dataEl.textContent);
    const T = JSON.parse(document.getElementById('orI18n').textContent);
    const lang = document.documentElement.lang || 'fr';
    const $ = id => document.getElementById(id);

    /* ── Textes ── */
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fill = (s, vars) => String(s ?? '').replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
    const t = (key, vars = {}) => fill(T[key] ?? key, vars);
    const rules = new Intl.PluralRules(lang);
    const numFmt = new Intl.NumberFormat(lang, { maximumFractionDigits: 3 });
    const num = n => numFmt.format(n);
    const pick = (base, n) => T[base + '_' + rules.select(n)] ?? T[base + '_other'] ?? T[base + '_one'] ?? base;
    const plural = (base, n) => fill(pick(base, n), { n: num(n) });
    const word = (base, n) => pick(base, n);

    /* ── Dates (ISO AAAA-MM-JJ, à midi UTC pour ignorer les changements d'heure) ── */
    const dt = s => new Date(s + 'T12:00:00Z');
    const add = (s, n) => { const d = dt(s); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
    const fmt = opts => { const f = new Intl.DateTimeFormat(lang, { timeZone: 'UTC', ...opts }); return s => f.format(dt(s)); };
    const longDay = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
    const shortDow = fmt({ weekday: 'short' });
    const dayNum = fmt({ day: 'numeric' });
    const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
    const TODAY = B.today, TOMORROW = add(B.today, 1);

    /* ── Données ── */
    const P = Object.fromEntries(B.products.map(p => [p.id, p]));
    const CAT = Object.fromEntries(B.categories.map(c => [c.id, c]));
    const catName = id => (CAT[id] && CAT[id].name) || t('or_without_category');
    const qtyOf = {};   // quantité commandée sur la période, par produit
    for (const o of B.orders) for (const l of o.lines) qtyOf[l.p] = (qtyOf[l.p] || 0) + l.q;
    const amount = (pcs, kg) => [pcs ? plural('or_n_pieces', pcs) : '', kg ? plural('or_n_kg', kg) : ''].filter(Boolean).join(' · ') || '—';

    /* ── État : null = tout ; dans l'URL pour qu'un lien rouvre le même écran ── */
    const url = new URL(location.href);
    const fromUrl = k => { const v = url.searchParams.get(k); return v === null ? null : new Set(v.split(',').filter(Boolean)); };
    const S = { cats: fromUrl('cat'), prods: fromUrl('prod'), view: url.searchParams.get('view') === 'products' ? 'products' : 'orders' };
    // Des catégories absentes de cette période (lien ancien, autres dates) ne vident pas l'écran.
    if (S.cats) { S.cats = new Set([...S.cats].filter(id => CAT[id])); if (!S.cats.size || S.cats.size === B.categories.length) S.cats = null; }

    const catOk = id => !S.cats || S.cats.has(P[id].cat);
    const lineOk = l => catOk(l.p) && (!S.prods || S.prods.has(l.p));
    const filtering = () => !!(S.cats || S.prods);
    function filtered() {
        const any = filtering();
        return B.orders.map(o => ({ o, hit: o.lines.filter(lineOk) })).filter(x => !any ? true : x.hit.length > 0);
    }
    function catOptions() {
        const pcs = {}, kg = {};
        for (const id in qtyOf) { const c = P[id].cat; (P[id].piece ? pcs : kg)[c] = ((P[id].piece ? pcs : kg)[c] || 0) + qtyOf[id]; }
        return B.categories.map(c => ({ id: c.id, label: catName(c.id), count: amount(pcs[c.id] || 0, kg[c.id] || 0) }));
    }
    function prodOptions() {
        return B.products.filter(p => catOk(p.id)).map(p => ({
            id: p.id, label: p.name, group: catName(p.cat),
            count: p.piece ? amount(qtyOf[p.id] || 0, 0) : amount(0, qtyOf[p.id] || 0),
        }));
    }
    // Un produit coché qui sort de la liste (catégorie décochée) sort aussi du filtre.
    function prune() {
        if (!S.prods) return;
        const ok = new Set(prodOptions().map(o => o.id));
        S.prods = new Set([...S.prods].filter(id => ok.has(id)));
        if (!S.prods.size || S.prods.size === ok.size) S.prods = null;
    }
    prune();

    function syncUrl() {
        const u = new URL(location.href);
        const put = (k, v) => (v === null ? u.searchParams.delete(k) : u.searchParams.set(k, v));
        u.searchParams.delete('preset');
        put('from', B.from); put('to', B.to);
        put('cat', S.cats ? [...S.cats].join(',') : null);
        put('prod', S.prods ? [...S.prods].join(',') : null);
        put('view', S.view === 'products' ? 'products' : null);
        history.replaceState(null, '', u.pathname + '?' + u.searchParams.toString() + u.hash);
        // Changer la période garde les filtres : le formulaire les renvoie.
        const hidden = (id, v) => { const el = $(id); el.value = v ?? ''; el.disabled = v === null; };
        hidden('orCatInput', S.cats ? [...S.cats].join(',') : null);
        hidden('orProdInput', S.prods ? [...S.prods].join(',') : null);
        hidden('orViewInput', S.view === 'products' ? 'products' : null);
    }

    /* ── Liste à cocher : bouton + panneau (tiroir sur mobile) ── */
    const boxes = [];
    const mobile = () => matchMedia('(max-width:699px)').matches;
    function Listbox(host, cfg) {
        const id = host.id;
        host.innerHTML = `<span class="or-lbl" id="${id}-l">${esc(cfg.label)}</span>
<button type="button" class="or-lb-btn" aria-haspopup="dialog" aria-expanded="false" aria-controls="${id}-p" aria-labelledby="${id}-l ${id}-v"><span class="or-v" id="${id}-v"></span><i class="bi bi-chevron-down" aria-hidden="true"></i></button>
<div class="or-lb-pop" id="${id}-p" role="dialog" aria-modal="false" aria-label="${esc(cfg.label)}" hidden>
 <div class="or-lb-head"><strong>${esc(cfg.label)}</strong><button type="button" class="or-lb-x" aria-label="${esc(t('or_close'))}"><i class="bi bi-x" aria-hidden="true"></i></button></div>
 <div class="or-lb-tools">
  <label class="or-search"><i class="bi bi-search" aria-hidden="true"></i><input type="search" placeholder="${esc(cfg.placeholder)}" aria-label="${esc(cfg.placeholder)}" autocomplete="off"></label>
  <div class="or-lb-acts"><button type="button" data-all="1">${esc(t('or_check_all'))}</button><button type="button" data-all="0">${esc(t('or_uncheck_all'))}</button></div>
 </div>
 <div class="or-lb-list" role="group" aria-label="${esc(cfg.label)}"></div>
 <div class="or-lb-foot"><button type="button" class="or-btn or-btn-p or-lb-ok"></button></div>
</div>`;
        const btn = host.querySelector('.or-lb-btn'), pop = host.querySelector('.or-lb-pop'), list = host.querySelector('.or-lb-list');
        const search = host.querySelector('input[type=search]'), val = host.querySelector('.or-v'), ok = host.querySelector('.or-lb-ok');
        const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        const visible = () => { const q = norm(search.value.trim()); return cfg.options().filter(o => !q || norm(o.label).includes(q)); };
        const current = () => (cfg.get() ? new Set(cfg.get()) : new Set(cfg.options().map(o => o.id)));
        const set = s => { const all = cfg.options().map(o => o.id); cfg.set(s.size === all.length && all.every(x => s.has(x)) ? null : s); };

        function draw() {
            const sel = cfg.get(), opts = visible();
            let h = '', g = null;
            for (const o of opts) {
                if (o.group && o.group !== g) { g = o.group; h += `<div class="or-opt-g">${esc(g)}</div>`; }
                h += `<label class="or-opt"><input type="checkbox" value="${esc(o.id)}"${!sel || sel.has(o.id) ? ' checked' : ''}><span>${esc(o.label)}</span><span class="or-c">${esc(o.count)}</span></label>`;
            }
            list.innerHTML = h || `<p class="or-lb-empty">${esc(search.value.trim() ? t('or_no_result', { q: search.value.trim() }) : cfg.empty)}</p>`;
        }
        function open() {
            boxes.forEach(b => b !== api && b.close(false));
            search.value = ''; draw(); pop.hidden = false;
            btn.setAttribute('aria-expanded', 'true');
            document.body.classList.add('or-lb-open');
            // Sur mobile, le clavier masquerait la liste : le focus va à la première case.
            (mobile() ? list.querySelector('input') || search : search).focus({ preventScroll: true });
        }
        function close(focusBtn = true) {
            if (pop.hidden) return;
            pop.hidden = true; btn.setAttribute('aria-expanded', 'false');
            if (!boxes.some(b => b.isOpen())) document.body.classList.remove('or-lb-open');
            if (focusBtn) btn.focus({ preventScroll: true });
        }
        btn.addEventListener('click', () => (pop.hidden ? open() : close()));
        host.querySelector('.or-lb-x').addEventListener('click', () => close());
        ok.addEventListener('click', () => close());
        search.addEventListener('input', draw);
        search.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
        list.addEventListener('change', e => {
            const s = current();
            e.target.checked ? s.add(e.target.value) : s.delete(e.target.value);
            set(s); render(api);
        });
        host.querySelectorAll('[data-all]').forEach(b => b.addEventListener('click', () => {
            const s = current();
            visible().forEach(o => (b.dataset.all === '1' ? s.add(o.id) : s.delete(o.id)));
            set(s); draw(); render(api);
        }));
        pop.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
        function refresh() {
            const sel = cfg.get(), opts = cfg.options(), n = opts.length;
            const chosen = sel ? opts.filter(o => sel.has(o.id)) : opts;
            val.classList.toggle('is-all', !sel);
            val.textContent = !sel ? `${cfg.all} (${num(n)})`
                : !chosen.length ? cfg.none
                : chosen.length <= 2 ? chosen.map(o => o.label).join(', ')
                : t('or_selected_of', { n: num(chosen.length), total: num(n) });
            const c = blocked() ? 0 : filtered().length;
            ok.textContent = c ? t('or_show', { n: plural('or_n_orders', c) }) : t('or_show_none');
        }
        const api = { host, close, draw, refresh, isOpen: () => !pop.hidden };
        boxes.push(api);
        return api;
    }

    const lbCat = Listbox($('orLbCat'), {
        label: t('or_categories'), placeholder: t('or_search_category'), all: t('or_all_categories'), none: t('or_no_category'), empty: t('or_no_category'),
        options: catOptions, get: () => S.cats, set: v => { S.cats = v; prune(); },
    });
    const lbProd = Listbox($('orLbProd'), {
        label: t('or_products'), placeholder: t('or_search_product'), all: t('or_all_products'), none: t('or_no_product'), empty: t('or_no_option'),
        options: prodOptions, get: () => S.prods, set: v => { S.prods = v; },
    });
    $('orLists').hidden = false;
    document.addEventListener('click', e => boxes.forEach(b => b.isOpen() && !b.host.contains(e.target) && b.close(false)));
    $('orScrim').addEventListener('click', () => boxes.forEach(b => b.close()));

    /* ── Rendu ── */
    const blocked = () => (S.cats && !S.cats.size) || (S.prods && !S.prods.size);
    function render(from) {
        pinned = null;
        boxes.forEach(b => b.refresh());
        if (from === lbCat && lbProd.isOpen()) lbProd.draw();
        const F = blocked() ? [] : filtered();

        // Filtres actifs, en texte.
        const parts = [];
        if (S.cats) parts.push(`<b>${esc(S.cats.size > 2 ? plural('or_n_categories', S.cats.size) : S.cats.size ? [...S.cats].map(catName).join(', ') : t('or_no_category'))}</b>`);
        if (S.prods) parts.push(`<b>${esc(S.prods.size > 2 ? plural('or_n_products', S.prods.size) : S.prods.size ? [...S.prods].map(id => P[id].name).join(', ') : t('or_no_product'))}</b>`);
        $('orActive').hidden = !parts.length;
        $('orActiveTxt').innerHTML = esc(t('or_only')) + ' ' + parts.join(' · ');

        const wl = $('orWithoutLines');
        const missing = +wl.dataset.count || 0;
        wl.hidden = !missing;
        if (missing) wl.innerHTML = '<i class="bi bi-info-circle" aria-hidden="true"></i> ' + esc(plural('or_without_lines', missing));

        // Période et chiffres clés.
        $('orCaption').innerHTML = B.days.length === 1
            ? `<b>${esc(cap(longDay(B.from)))}</b>`
            : esc(t('or_range', { from: '\u0001', to: '\u0002', n: plural('or_n_days', B.days.length) }))
                .replace('\u0001', `<b>${esc(longDay(B.from))}</b>`).replace('\u0002', `<b>${esc(longDay(B.to))}</b>`);
        let pcs = 0, kg = 0;
        const products = new Set(), clients = new Set();
        F.forEach(({ o, hit }) => {
            clients.add(o.client || '#' + o.id);
            hit.forEach(l => { P[l.p].piece ? (pcs += l.q) : (kg += l.q); products.add(l.p); });
        });
        const kpi = (n, base, extra = '') => `<div class="or-card or-kpi"><strong>${esc(num(n))}</strong><span>${esc(word(base, n))}${extra}</span></div>`;
        $('orKpis').innerHTML = kpi(F.length, 'or_w_orders') + kpi(pcs, 'or_w_pieces', kg ? ' · ' + esc(plural('or_n_kg', kg)) : '')
            + kpi(products.size, 'or_w_products') + kpi(clients.size, 'or_w_clients');

        for (const b of $('orViews').children) b.setAttribute('aria-pressed', String(b.dataset.view === S.view));
        $('orVOrders').hidden = S.view !== 'orders';
        $('orVProducts').hidden = S.view !== 'products';

        const byDay = {};
        F.forEach(x => (byDay[x.o.date] ??= []).push(x));
        renderOrders(byDay);
        renderMatrix(F);
        syncUrl();
    }

    function blockedNotice() {
        const msg = S.cats && !S.cats.size ? t('or_none_checked') : t('or_none_products_checked');
        return `<div class="or-card or-empty"><p>${esc(msg)}</p><button type="button" class="or-btn or-btn-s" data-or-reset>${esc(t('or_show_all'))}</button></div>`;
    }

    function renderOrders(byDay) {
        const D = B.days;
        $('orDaybar').parentElement.hidden = D.length < 2;
        $('orDaybar').innerHTML = D.map(d => {
            const n = (byDay[d] || []).length;
            return `<a href="#or-d-${d}" class="or-dt${n ? '' : ' is-empty'}" data-d="${d}"><small>${esc(shortDow(d))}${d === TODAY ? ' · ' + esc(t('or_today_short')) : ''}</small><strong>${esc(dayNum(d))}</strong><small>${n ? esc(plural('or_n_cmd', n)) : '—'}</small></a>`;
        }).join('');
        if (blocked()) { $('orDays').innerHTML = blockedNotice(); return; }
        $('orDays').innerHTML = D.map(d => {
            const L = byDay[d] || [];
            let pcs = 0, kg = 0;
            L.forEach(x => x.hit.forEach(l => (P[l.p].piece ? (pcs += l.q) : (kg += l.q))));
            const rel = d === TODAY ? t('or_today') : d === TOMORROW ? t('or_tomorrow') : '';
            return `<section class="or-day" id="or-d-${d}" aria-labelledby="or-h-${d}">
<h2 id="or-h-${d}" tabindex="-1">${esc(cap(longDay(d)))}${rel ? ` <span class="or-when">${esc(rel)}</span>` : ''}</h2>
<p class="or-meta">${L.length ? esc(plural('or_n_orders', L.length)) + (pcs || kg ? ' · ' + esc(amount(pcs, kg)) : '') : '&nbsp;'}</p>
${L.length ? `<div class="or-ords">${L.map(card).join('')}</div>` : `<p class="or-none">${esc(filtering() ? t('or_none_day_filtered') : t('or_none_day'))}</p>`}
</section>`;
        }).join('');
        spy();
    }

    const STATUS_ICON = { new: 'bi-clock', in_production: 'bi-hourglass-split', completed: 'bi-check2-circle', picked_up: 'bi-bag-check', unpicked: 'bi-exclamation-triangle', unknown: 'bi-question-circle' };
    function card({ o, hit }) {
        const rest = o.lines.length - hit.length;
        const client = o.client || t('or_unknown_client');
        const time = o.time || t('or_no_time');
        const who = [o.b2b ? t('or_professional') : t('or_individual'), o.phone].filter(Boolean).join(' · ');
        let lines;
        if (!o.known) lines = `<li class="or-more">${esc(t('or_lines_unknown'))}</li>`;
        else if (!o.lines.length) lines = '<li class="or-more">—</li>';
        else lines = hit.map(l => `<li><b>${esc(num(l.q))}${P[l.p].piece ? '' : ' kg'}</b> ${esc(P[l.p].name)}${l.note ? ' <em class="text-break">(' + esc(l.note) + ')</em>' : ''}</li>`).join('')
            + (rest ? `<li class="or-more">${esc(plural('or_more', rest))}</li>` : '');
        return `<a class="or-card or-ord" href="${esc(B.root)}/orders/${encodeURIComponent(o.id)}" aria-label="${esc(t('or_order_label', { id: o.id, client, time }))}">
<div class="or-t"><strong>${esc(time)}</strong><small>#${esc(o.id)}</small></div>
<div class="or-who"><strong>${esc(client)}</strong><small>${esc(who)}</small></div>
<ul>${lines}${o.comment ? '<li class="text-break"><i class="bi bi-chat-left-text" aria-hidden="true"></i> ' + esc(o.comment) + '</li>' : ''}</ul>
<div class="or-st or-st-${esc(o.status)}"><i class="bi ${STATUS_ICON[o.status] || STATUS_ICON.unknown}" aria-hidden="true"></i>${esc(T['status_' + o.status] ?? o.status)}</div>
</a>`;
    }

    function renderMatrix(F) {
        const D = B.days, table = $('orMatrix');
        if (blocked() || !F.some(x => x.hit.length)) {
            table.innerHTML = `<tbody><tr><td class="or-z" style="position:static;text-align:center;height:96px">${blocked() ? '' : esc(t('or_none_period'))}</td></tr></tbody>`;
            if (blocked()) table.querySelector('td').innerHTML = blockedNotice();
            return;
        }
        const q = {};
        F.forEach(({ o, hit }) => hit.forEach(l => { (q[l.p] ??= {})[o.date] = (q[l.p][o.date] || 0) + l.q; }));
        const td = (v, d, p) => {
            const cls = d === TODAY ? 'or-today' : '';
            if (!v) return `<td class="or-z ${cls}">—</td>`;
            if (!p) return `<td class="${cls}">${esc(num(v))}</td>`;
            const label = t('or_cell_label', { q: num(v), product: P[p].name, day: longDay(d) });
            return `<td class="${cls}"><button type="button" class="or-q" data-p="${esc(p)}" data-d="${d}" aria-label="${esc(label)}">${esc(num(v))}</button></td>`;
        };
        const sum = m => Object.values(m).reduce((s, v) => s + v, 0);
        let h = `<thead><tr><th scope="col">${esc(t('or_product'))}</th>${D.map(d => `<th scope="col" class="${d === TODAY ? 'or-today' : ''}">${esc(shortDow(d))}<strong>${esc(dayNum(d))}</strong></th>`).join('')}<th scope="col" class="or-tot">${esc(t('or_total'))}</th></tr></thead><tbody>`;
        // Les sous-totaux et le total ne comptent que les pièces : on n'additionne pas des kilos et des pièces.
        const all = {};
        for (const c of B.categories) {
            const ps = B.products.filter(p => p.cat === c.id && q[p.id]);
            if (!ps.length) continue;
            const cm = {};
            ps.forEach(p => D.forEach(d => {
                if (!p.piece) return;
                const v = q[p.id][d] || 0;
                cm[d] = (cm[d] || 0) + v; all[d] = (all[d] || 0) + v;
            }));
            h += `<tr class="or-cat"><th scope="rowgroup">${esc(catName(c.id))}</th>${D.map(d => td(cm[d], d)).join('')}<td class="or-tot">${sum(cm) ? esc(num(sum(cm))) : '—'}</td></tr>`;
            h += ps.map(p => `<tr><th scope="row">${esc(p.name)}${p.piece ? '' : ' (kg)'}</th>${D.map(d => td(q[p.id][d], d, p.id)).join('')}<td class="or-tot">${esc(num(sum(q[p.id])))}</td></tr>`).join('');
        }
        h += `</tbody><tfoot><tr><td>${esc(t('or_total'))}</td>${D.map(d => `<td class="${d === TODAY ? 'or-today' : ''}">${all[d] ? esc(num(all[d])) : '—'}</td>`).join('')}<td class="or-tot">${sum(all) ? esc(num(sum(all))) : '—'}</td></tr></tfoot>`;
        table.innerHTML = h;
    }

    /* ── Aller à un jour : défilement sous les barres collantes + focus ; jour courant mis en avant ── */
    function measureTop() {
        const bar = document.querySelector('.app-topbar');
        const top = bar && getComputedStyle(bar).position !== 'static' ? Math.round(bar.getBoundingClientRect().height) : 0;
        root.style.setProperty('--or-top', top + 'px');
        return top;
    }
    // Le jour choisi reste mis en avant jusqu'à ce que l'utilisateur fasse
    // défiler lui-même : en bas de page, le défilement ne peut pas amener ce
    // jour sous la barre, et le repérage désignerait le jour d'avant.
    let pinned = null;
    ['wheel', 'touchmove', 'keydown'].forEach(ev => addEventListener(ev, () => { pinned = null; }, { passive: true }));
    function goDay(d) {
        const s = $('or-d-' + d);
        if (!s) return;
        pinned = d;
        s.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
        $('or-h-' + d).focus({ preventScroll: true });
        mark(d);
    }
    function mark(d) {
        document.querySelectorAll('.or-dt').forEach(a => {
            const on = a.dataset.d === d;
            a.classList.toggle('is-on', on);
            on ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current');
            if (on) {
                // Défilement horizontal de la barre seulement : scrollIntoView ferait aussi défiler la page.
                const bar = a.parentElement, l = a.offsetLeft - bar.offsetLeft;
                if (l < bar.scrollLeft || l + a.offsetWidth > bar.scrollLeft + bar.clientWidth) {
                    bar.scrollTo({ left: l - (bar.clientWidth - a.offsetWidth) / 2, behavior: 'smooth' });
                }
            }
        });
    }
    function spy() {
        if (S.view !== 'orders') return;
        const days = document.querySelectorAll('.or-day');
        if (!days.length) return;
        if (pinned && $('or-d-' + pinned)) { mark(pinned); return; }
        const nav = document.querySelector('.or-daybar');
        const y = (nav && !nav.hidden ? nav.getBoundingClientRect().bottom : measureTop()) + 24;
        let cur = days[0].id.slice(5);
        days.forEach(s => { if (s.getBoundingClientRect().top <= y) cur = s.id.slice(5); });
        mark(cur);
    }
    let frame = 0;
    addEventListener('scroll', () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(spy); }, { passive: true });
    addEventListener('resize', measureTop, { passive: true });
    $('orDaybar').addEventListener('click', e => { const a = e.target.closest('.or-dt'); if (!a) return; e.preventDefault(); goDay(a.dataset.d); });

    /* ── Événements ── */
    const form = $('orForm');
    const submitDates = () => {
        if (!$('orFrom').value || !$('orTo').value) return;
        if ($('orTo').value < $('orFrom').value) $('orTo').value = $('orFrom').value;
        form.requestSubmit ? form.requestSubmit() : form.submit();
    };
    $('orFrom').addEventListener('change', submitDates);
    $('orTo').addEventListener('change', submitDates);
    $('orViews').addEventListener('click', e => {
        const b = e.target.closest('[data-view]');
        if (!b || S.view === b.dataset.view) return;
        S.view = b.dataset.view; render();
    });
    const reset = () => { S.cats = null; S.prods = null; render(); };
    $('orReset').addEventListener('click', reset);
    root.addEventListener('click', e => { if (e.target.closest('[data-or-reset]')) reset(); });
    $('orMatrix').addEventListener('click', e => {
        const b = e.target.closest('.or-q');
        if (!b) return;
        const p = b.dataset.p;
        S.prods = new Set([p]);
        if (S.cats && !S.cats.has(P[p].cat)) S.cats.add(P[p].cat);
        S.view = 'orders';
        render();
        requestAnimationFrame(() => goDay(b.dataset.d));
    });

    measureTop();
    render();
    if (location.hash.startsWith('#or-d-')) requestAnimationFrame(() => goDay(location.hash.slice(6)));
})();
