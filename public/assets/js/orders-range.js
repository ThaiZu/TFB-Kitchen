/* Commandes à venir (/orders) : filtres par catégorie et produit, vue par
   commande, par produit et par heure, sur les commandes de la période déjà chargées
   (voir OrderRangeBook.php). La période, elle, passe par le serveur.
   L'écran relit ses commandes toutes les minutes, et au réveil de la tablette :
   laissé ouvert depuis le matin, il montrait encore les commandes du matin. */
(function () {
    'use strict';
    const root = document.getElementById('or');
    const dataEl = document.getElementById('orData');
    if (!root || !dataEl) return;

    let B = JSON.parse(dataEl.textContent);
    const T = JSON.parse(document.getElementById('orI18n').textContent);
    const lang = document.documentElement.lang || 'fr';
    const $ = id => document.getElementById(id);

    /* ── Textes ── */
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fill = (s, vars) => String(s ?? '').replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
    const t = (key, vars = {}) => fill(T[key] ?? key, vars);
    const icon = name => Kit.icon(name).outerHTML;
    const rules = new Intl.PluralRules(lang);
    const num = n => Kit.number(n);
    const plural = (base, n) => fill(T[base + '_' + rules.select(n)] ?? T[base + '_other'] ?? base, { n: num(n) });
    const number = o => t('order_number', { id: o.id });

    /* ── Dates (ISO AAAA-MM-JJ, à midi UTC pour ignorer les changements d'heure) ── */
    const dt = s => new Date(s + 'T12:00:00Z');
    const add = (s, n) => { const d = dt(s); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
    const shortDow = d => Kit.dateShort(d).split(' ')[0];
    const dayNum = d => +d.slice(8);
    // Au milieu d'une phrase, seul l'anglais garde la majuscule du jour.
    const longDay = d => { const s = Kit.dateTitle(d); return lang === 'en' ? s : s[0].toLowerCase() + s.slice(1); };
    let TODAY = B.today, TOMORROW = add(B.today, 1);

    /* ── Données ── Relues à chaque lecture : tout ce qui suit part de B. */
    let P, CAT, qtyOf;   // produits, catégories, et la quantité à préparer sur la période, par produit
    // Une portion (1/2, 1/4…) est un article à part : elle se lit après la quantité, ou après le nom quand la quantité est ailleurs.
    const named = p => p.name + (p.part ? ' · ' + p.part : '');
    const count = (q, p) => num(q) + (p.piece ? '' : ' kg') + (p.part ? ' × ' + p.part : '');
    const catName = id => (CAT[id] && CAT[id].name) || t('or_without_category');
    // Une commande annulée reste dans la liste, avec son mot, mais n'est plus à préparer : elle ne compte nulle part.
    const live = o => o.status !== 'cancelled', active = L => L.filter(x => live(x.o));
    function index() {
        TODAY = B.today; TOMORROW = add(B.today, 1);
        P = Object.fromEntries(B.products.map(p => [p.id, p]));
        CAT = Object.fromEntries(B.categories.map(c => [c.id, c]));
        qtyOf = {};
        for (const o of B.orders.filter(live)) for (const l of o.lines) qtyOf[l.p] = (qtyOf[l.p] || 0) + l.q;
    }
    index();
    const amount = (pcs, kg) => [pcs ? plural('or_n_pieces', pcs) : '', kg ? plural('or_n_kg', kg) : ''].filter(Boolean).join(' · ') || '—';

    /* ── État : null (rien de coché) = tout ; dans l'URL pour qu'un lien rouvre le même écran ── */
    const url = new URL(location.href);
    const fromUrl = k => { const v = url.searchParams.get(k); return v === null ? null : new Set(v.split(',').filter(Boolean)); };
    const S = { cats: fromUrl('cat'), prods: fromUrl('prod'), view: ['products', 'hours'].includes(url.searchParams.get('view')) ? url.searchParams.get('view') : 'orders' };
    // Des catégories absentes de cette période (lien ancien, autres dates, ou
    // disparues depuis la dernière lecture) ne vident pas l'écran.
    const keepKnownCats = () => { if (S.cats) { S.cats = new Set([...S.cats].filter(id => CAT[id])); if (!S.cats.size) S.cats = null; } };
    keepKnownCats();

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
            id: p.id, label: named(p), group: catName(p.cat),
            count: p.piece ? amount(qtyOf[p.id] || 0, 0) : amount(0, qtyOf[p.id] || 0),
        }));
    }
    // Un produit coché qui sort de la liste (catégorie décochée) sort aussi du filtre.
    function prune() {
        if (!S.prods) return;
        const ok = new Set(prodOptions().map(o => o.id));
        S.prods = new Set([...S.prods].filter(id => ok.has(id)));
        if (!S.prods.size) S.prods = null;
    }
    prune();

    function syncUrl() {
        const u = new URL(location.href);
        const put = (k, v) => (v === null ? u.searchParams.delete(k) : u.searchParams.set(k, v));
        u.searchParams.delete('preset');
        put('from', B.from); put('to', B.to);
        put('cat', S.cats ? [...S.cats].join(',') : null);
        put('prod', S.prods ? [...S.prods].join(',') : null);
        put('view', S.view === 'orders' ? null : S.view);
        history.replaceState(null, '', u.pathname + '?' + u.searchParams.toString() + u.hash);
        // Changer la période garde les filtres : le formulaire les renvoie.
        const hidden = (id, v) => { const el = $(id); el.value = v ?? ''; el.disabled = v === null; };
        hidden('orCatInput', S.cats ? [...S.cats].join(',') : null);
        hidden('orProdInput', S.prods ? [...S.prods].join(',') : null);
        hidden('orViewInput', S.view === 'orders' ? null : S.view);
    }

    /* ── Liste à cocher : bouton + panneau (tiroir sur mobile) ── */
    const boxes = [];
    const mobile = () => matchMedia('(max-width:699px)').matches;
    function Listbox(host, cfg) {
        const id = host.id;
        host.innerHTML = `<span class="or-lbl" id="${id}-l">${esc(cfg.label)}</span>
<button type="button" class="or-lb-btn" aria-haspopup="dialog" aria-expanded="false" aria-controls="${id}-p" aria-labelledby="${id}-l ${id}-v"><span class="or-v" id="${id}-v"></span>${icon('chevron-down')}</button>
<div class="or-lb-pop" id="${id}-p" role="dialog" aria-modal="false" aria-label="${esc(cfg.label)}" hidden>
 <div class="or-lb-head k-drawer-h"><strong class="k-h2">${esc(cfg.label)}</strong><button type="button" class="k-ib or-lb-x" aria-label="${esc(t('or_close'))}">${icon('x')}</button></div>
${cfg.placeholder ? ` <div class="or-lb-tools"><label class="or-search">${icon('search')}<input type="search" placeholder="${esc(cfg.placeholder)}" aria-label="${esc(cfg.placeholder)}" autocomplete="off"></label></div>` : ''}
 <div class="or-lb-list" role="group" aria-label="${esc(cfg.label)}"></div>
 <div class="or-lb-foot"><button type="button" class="or-btn or-btn-p or-lb-ok"></button></div>
</div>`;
        const btn = host.querySelector('.or-lb-btn'), pop = host.querySelector('.or-lb-pop'), list = host.querySelector('.or-lb-list');
        const search = host.querySelector('input[type=search]'), val = host.querySelector('.or-v'), ok = host.querySelector('.or-lb-ok');
        const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        const typed = () => search?.value.trim() ?? '';
        const visible = () => { const q = norm(typed()); return cfg.options().filter(o => !q || norm(o.label).includes(q)); };
        function draw() {
            const sel = cfg.get(), opts = visible();
            let h = '', g = null;
            for (const o of opts) {
                if (o.group && o.group !== g) { g = o.group; h += `<div class="or-opt-g">${esc(g)}</div>`; }
                h += `<label class="or-opt"><input type="checkbox" value="${esc(o.id)}"${sel?.has(o.id) ? ' checked' : ''}><span>${esc(o.label)}</span><span class="or-c">${esc(o.count)}</span></label>`;
            }
            list.innerHTML = h || `<p class="or-lb-empty">${esc(typed() ? t('or_no_result', { q: typed() }) : t('or_no_option'))}</p>`;
        }
        function open() {
            boxes.forEach(b => b !== api && b.close(false));
            if (search) search.value = '';
            draw(); pop.hidden = false;
            // « Voir » reste au-dessus des onglets : la liste défile dans la place qui reste.
            if (!mobile()) {
                const tabs = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-tabbar-h')) || 0;
                const room = () => innerHeight - pop.getBoundingClientRect().top - tabs - 12;
                if (room() < 320) scrollBy({ top: 320 - room(), behavior: 'instant' });
                pop.style.maxHeight = Math.max(200, Math.min(480, room())) + 'px';
            } else pop.style.maxHeight = '';
            btn.setAttribute('aria-expanded', 'true');
            document.body.classList.add('or-lb-open');
            // Sur mobile, le clavier masquerait la liste : le focus va à la première case.
            (mobile() || !search ? list.querySelector('input') || btn : search).focus({ preventScroll: true });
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
        search?.addEventListener('input', draw);
        search?.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
        list.addEventListener('change', e => {
            const s = new Set(cfg.get());
            e.target.checked ? s.add(e.target.value) : s.delete(e.target.value);
            cfg.set(s.size ? s : null); render(api);
        });
        pop.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
        function refresh() {
            const sel = cfg.get(), opts = cfg.options(), n = opts.length;
            const chosen = opts.filter(o => sel?.has(o.id));
            val.classList.toggle('is-all', !sel);
            val.textContent = !sel ? `${cfg.all} (${num(n)})`
                : chosen.length <= 2 ? chosen.map(o => o.label).join(', ')
                : t('or_selected_of', { n: num(chosen.length), total: num(n) });
            const c = filtered().length;
            ok.textContent = c ? t('or_show', { n: plural('or_n_orders', c) }) : t('or_show_none');
        }
        const api = { host, close, draw, refresh, isOpen: () => !pop.hidden };
        boxes.push(api);
        return api;
    }

    const lbCat = Listbox($('orLbCat'), {
        label: t('or_categories'), all: t('or_all_categories'),
        options: catOptions, get: () => S.cats, set: v => { S.cats = v; prune(); },
    });
    const lbProd = Listbox($('orLbProd'), {
        label: t('or_products'), placeholder: t('or_search_product'), all: t('or_all_products'),
        options: prodOptions, get: () => S.prods, set: v => { S.prods = v; },
    });
    $('orLists').hidden = false;
    document.addEventListener('click', e => boxes.forEach(b => b.isOpen() && !b.host.contains(e.target) && b.close(false)));
    $('orScrim').addEventListener('click', () => boxes.forEach(b => b.close()));

    /* ── Rendu ── */
    function render(from) {
        pinned = null;
        boxes.forEach(b => b.refresh());
        if (from === lbCat && lbProd.isOpen()) lbProd.draw();
        const F = filtered();

        // Filtres actifs, en texte.
        const parts = [];
        if (S.cats) parts.push(`<b>${esc(S.cats.size > 2 ? plural('or_n_categories', S.cats.size) : [...S.cats].map(catName).join(', '))}</b>`);
        if (S.prods) parts.push(`<b>${esc(S.prods.size > 2 ? plural('or_n_products', S.prods.size) : [...S.prods].map(id => (P[id] ? named(P[id]) : '')).join(', '))}</b>`);
        $('orActive').hidden = !parts.length;
        $('orActiveTxt').innerHTML = esc(t('or_only')) + ' ' + parts.join(' · ');

        const wl = $('orWithoutLines');
        const missing = +wl.dataset.count || 0;
        // Vide quand il n'y en a plus : l'écran se redessine après chaque relecture.
        Kit.message('warn', missing ? plural('or_without_lines', missing) : '', { into: wl });

        // Le compte suit les filtres : « 9 commandes · 163 pièces ».
        $('orSum').textContent = summary(F);

        for (const b of $('orViews').children) b.setAttribute('aria-pressed', String(b.dataset.view === S.view));
        $('orVOrders').hidden = S.view !== 'orders';
        $('orVProducts').hidden = S.view !== 'products';
        $('orVHours').hidden = S.view !== 'hours';

        const byDay = {};
        F.forEach(x => (byDay[x.o.date] ??= []).push(x));
        renderOrders(byDay);
        renderMatrix(active(F));
        renderHours(byDay);
        syncUrl();
    }

    function summary(L) {
        const A = active(L), off = L.length - A.length;
        let pcs = 0, kg = 0;
        A.forEach(x => x.hit.forEach(l => (P[l.p].piece ? (pcs += l.q) : (kg += l.q))));
        return [A.length || !off ? plural('or_n_orders', A.length) : '', pcs || kg ? amount(pcs, kg) : '', off ? plural('or_n_cancelled', off) : ''].filter(Boolean).join(' · ');
    }

    function dayTitle(d, id) {
        const rel = d === TODAY ? t('or_today') : d === TOMORROW ? t('or_tomorrow') : '';
        return `<h2 id="${id}" tabindex="-1">${esc(rel ? rel + ', ' + longDay(d) : Kit.dateTitle(d))}</h2>`;
    }

    function renderOrders(byDay) {
        const D = B.days;
        $('orDaybar').parentElement.hidden = D.length < 2;
        $('orDaybar').innerHTML = D.map(d => {
            const n = active(byDay[d] || []).length;
            return `<a href="#or-d-${d}" class="or-dt${n ? '' : ' is-empty'}" data-d="${d}"><small>${esc(shortDow(d))}${d === TODAY ? ' · ' + esc(t('or_today_short')) : ''}</small><strong>${esc(dayNum(d))}</strong><small>${n ? esc(plural('or_n_cmd', n)) : '—'}</small></a>`;
        }).join('');
        $('orDays').innerHTML = D.map(d => {
            const L = byDay[d] || [];
            return `<section class="or-day" id="or-d-${d}" aria-labelledby="or-h-${d}">
${dayTitle(d, 'or-h-' + d)}
<p class="or-meta">${L.length ? esc(summary(L)) : '&nbsp;'}</p>
${L.length ? `<div class="or-ords">${L.map(card).join('')}</div>` : `<p class="or-none">${esc(filtering() ? t('or_none_day_filtered') : t('or_none_day'))}</p>`}
</section>`;
        }).join('');
        spy();
    }

    // La remarque de la commande : une bulle, à ne pas confondre avec la note d'un produit.
    const BUBBLE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
    function card({ o, hit }) {
        const rest = o.lines.length - hit.length;
        const client = o.client || t('or_unknown_client');
        const time = o.time || t('or_no_time');
        const who = [o.b2b ? esc(t('or_professional')) : '', o.phone ? `<span class="or-tel">${esc(o.phone)}</span>` : ''].filter(Boolean).join(' · ');
        const state = Kit.orderState(o.status);
        const origin = T['or_origin_' + o.origin]; // absent si l'API ne dit pas d'où vient la commande
        let lines;
        if (!o.known) lines = `<li class="or-more">${esc(t('or_lines_unknown'))}</li>`;
        else if (!o.lines.length) lines = '<li class="or-more">—</li>';
        else lines = hit.map(l => `<li><b>${esc(count(l.q, P[l.p]))}</b> <span>${esc(P[l.p].name)}${l.configuration ? ' <small>' + esc(l.configuration) + '</small>' : ''}${l.note ? ' <small>' + esc(l.note) + '</small>' : ''}</span></li>`).join('')
            + (rest ? `<li class="or-more">${esc(plural('or_more', rest))}</li>` : '');
        return `<a class="or-card or-ord${origin ? ' or-ord-from' : ''}${o.comment ? ' or-ord-com' : ''}" href="${esc(B.root)}/orders/${encodeURIComponent(o.id)}" aria-label="${esc(t('or_order_label', { id: o.id, client, time }) + (origin ? ', ' + origin : ''))}">
<div class="or-t"><strong>${esc(time)}</strong><small>${esc(number(o))}</small></div>
<div class="or-who"><strong>${esc(client)}</strong><small>${who}</small></div>
${o.comment ? `<div class="or-com">${BUBBLE}<span class="text-break">${esc(o.comment)}</span></div>` : ''}
<ul>${lines}</ul>
<div class="or-side"><span class="k-state is-${state.tone}">${esc(state.label)}</span>${origin ? `<span class="or-from or-from-${esc(o.origin)}">${esc(origin)}</span>` : ''}</div>
</a>`;
    }

    function renderMatrix(F) {
        const D = B.days, table = $('orMatrix');
        if (!F.some(x => x.hit.length)) {
            table.innerHTML = `<tbody><tr><td class="or-z" style="position:static;text-align:center;height:96px">${esc(t('or_none_period'))}</td></tr></tbody>`;
            return;
        }
        const q = {};
        F.forEach(({ o, hit }) => hit.forEach(l => { (q[l.p] ??= {})[o.date] = (q[l.p][o.date] || 0) + l.q; }));
        const td = (v, d, p) => {
            const cls = d === TODAY ? 'or-today' : '';
            if (!v) return `<td class="or-z ${cls}">—</td>`;
            if (!p) return `<td class="${cls}">${esc(num(v))}</td>`;
            const label = t('or_cell_label', { q: num(v), product: named(P[p]), day: longDay(d) });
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
            h += ps.map(p => `<tr><th scope="row">${esc(named(p))}${p.piece ? '' : ' (kg)'}</th>${D.map(d => td(q[p.id][d], d, p.id)).join('')}<td class="or-tot">${esc(num(sum(q[p.id])))}</td></tr>`).join('');
        }
        h += `</tbody><tfoot><tr><td>${esc(t('or_total'))}</td>${D.map(d => `<td class="${d === TODAY ? 'or-today' : ''}">${all[d] ? esc(num(all[d])) : '—'}</td>`).join('')}<td class="or-tot">${sum(all) ? esc(num(sum(all))) : '—'}</td></tr></tfoot>`;
        table.innerHTML = h;
    }

    /* ── Par heure : heure de retrait → catégorie → produit ── */
    const hourName = h => (h === 'none' ? t('or_no_hour') : t('or_hour', { h }));
    function hoursOf(list) {
        const H = {};
        for (const { o, hit } of list) {
            const h = o.time ? o.time.slice(0, 2) : 'none';
            const x = (H[h] ??= { h, orders: 0, pcs: 0, kg: 0, q: {}, empty: [] });
            x.orders++;
            // Articles non lus : la commande reste visible à son heure.
            if (!hit.length) x.empty.push(o);
            for (const l of hit) { x.q[l.p] = (x.q[l.p] || 0) + l.q; P[l.p].piece ? (x.pcs += l.q) : (x.kg += l.q); }
        }
        return Object.values(H).sort((a, b) => (a.h < b.h ? -1 : 1));   // « none » vient après les chiffres
    }
    function hourCard(d, x, level) {
        const groups = B.categories.map(c => ({ c, ps: B.products.filter(p => p.cat === c.id && x.q[p.id]) })).filter(g => g.ps.length);
        const product = p => {
            const q = count(x.q[p.id], p);
            return `<li><button type="button" class="or-hp" data-p="${esc(p.id)}" data-d="${d}" aria-label="${esc(t('or_cell_label', { q, product: p.name, day: longDay(d) }))}"><b>${esc(q)}</b><span>${esc(p.name)}</span></button></li>`;
        };
        const sum = (ps, piece) => ps.reduce((s, p) => s + (p.piece === piece ? x.q[p.id] : 0), 0);
        return `<section class="or-card or-hour" id="or-hh-${d}-${x.h}" aria-labelledby="or-ht-${d}-${x.h}">
<div class="or-hour-t"><h${level} class="or-hour-h" id="or-ht-${d}-${x.h}" tabindex="-1">${esc(hourName(x.h))}</h${level}><small>${esc(plural('or_n_orders', x.orders))}</small></div>
<div class="or-hour-c">${groups.map(({ c, ps }) => `<div class="or-hcat"><h${level + 1} class="or-hcat-h">${esc(catName(c.id))}<small>${esc(amount(sum(ps, true), sum(ps, false)))}</small></h${level + 1}><ul>${ps.map(product).join('')}</ul></div>`).join('')
            + x.empty.map(o => `<a class="or-hmiss" href="${esc(B.root)}/orders/${encodeURIComponent(o.id)}">${esc(number(o))} · ${esc(o.known ? '—' : t('or_lines_unknown'))}</a>`).join('')}</div>
</section>`;
    }
    function renderHours(byDay) {
        const bar = $('orHourbar'), box = $('orHours'), nav = $('orHourNav');
        bar.innerHTML = box.innerHTML = '';
        if (S.view !== 'hours') return;
        nav.hidden = true;
        // Un seul jour : la barre donne les heures. Plusieurs : les jours, comme « Par commande ».
        const one = B.days.length === 1;
        const hours = Object.fromEntries(B.days.map(d => [d, hoursOf(active(byDay[d] || []))]));
        const tile = (id, attrs, top, name, H) => {
            const pcs = H.reduce((s, x) => s + x.pcs, 0), kg = H.reduce((s, x) => s + x.kg, 0);
            return `<a href="#${id}" class="or-dt${H.length ? '' : ' is-empty'}"${attrs}>${top ? `<small>${esc(top)}</small>` : ''}<strong>${esc(name)}</strong><small>${esc(amount(pcs, pcs ? 0 : kg))}</small></a>`;
        };
        nav.setAttribute('aria-label', t(one ? 'or_hours_nav' : 'or_days_nav'));
        nav.hidden = one && hours[B.from].length < 2;
        bar.innerHTML = one
            ? hours[B.from].map(x => tile(`or-hh-${B.from}-${x.h}`, '', '', hourName(x.h), [x])).join('')
            : B.days.map(d => tile('or-hd-' + d, ` data-d="${d}"`, shortDow(d) + (d === TODAY ? ' · ' + t('or_today_short') : ''), dayNum(d), hours[d])).join('');
        box.innerHTML = B.days.map(d => {
            const cards = hours[d].length
                ? `<div class="or-hours">${hours[d].map(x => hourCard(d, x, one ? 2 : 3)).join('')}</div>`
                : `<p class="or-none">${esc(filtering() ? t('or_none_day_filtered') : t('or_none_day'))}</p>`;
            return one ? cards : `<section class="or-day" id="or-hd-${d}" aria-labelledby="or-hdt-${d}">${dayTitle(d, 'or-hdt-' + d)}${cards}</section>`;
        }).join('');
        spy();
    }

    /* ── Aller à un jour : défilement sous les barres collantes + focus ; jour courant mis en avant ── */
    function measureTop() {
        const bar = document.querySelector('.app-topbar');
        const top = bar && getComputedStyle(bar).position !== 'static' ? Math.round(bar.getBoundingClientRect().height) : 0;
        root.style.setProperty('--or-top', top + 'px');
        return top;
    }
    // Le jour (ou l'heure) choisi reste mis en avant jusqu'à ce que l'utilisateur
    // fasse défiler lui-même : en bas de page, le défilement ne peut pas amener
    // cette section sous la barre, et le repérage désignerait la précédente.
    let pinned = null;
    ['wheel', 'touchmove', 'keydown'].forEach(ev => addEventListener(ev, () => { pinned = null; }, { passive: true }));
    // La barre collante de la vue affichée ; chaque case mène à la section de son href.
    const currentBar = () => (S.view === 'orders' ? $('orDaybar') : S.view === 'hours' ? $('orHourbar') : null);
    const targetOf = a => a.getAttribute('href').slice(1);
    function goTo(id) {
        const s = $(id);
        if (!s) return;
        pinned = id;
        s.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
        s.querySelector('[tabindex="-1"]').focus({ preventScroll: true });
        mark(id);
    }
    function mark(id) {
        const bar = currentBar();
        if (!bar) return;
        for (const a of bar.children) {
            const on = targetOf(a) === id;
            a.classList.toggle('is-on', on);
            on ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current');
            if (on) {
                // Défilement horizontal de la barre seulement : scrollIntoView ferait aussi défiler la page.
                const l = a.offsetLeft - bar.offsetLeft;
                if (l < bar.scrollLeft || l + a.offsetWidth > bar.scrollLeft + bar.clientWidth) {
                    bar.scrollTo({ left: l - (bar.clientWidth - a.offsetWidth) / 2, behavior: 'smooth' });
                }
            }
        }
    }
    function spy() {
        const bar = currentBar();
        if (!bar || !bar.children.length) return;
        if (pinned && $(pinned)) { mark(pinned); return; }
        const nav = bar.parentElement;
        const y = (nav.hidden ? measureTop() : nav.getBoundingClientRect().bottom) + 24;
        const ids = [...bar.children].map(targetOf);
        let cur = ids[0];
        ids.forEach(id => { const s = $(id); if (s && s.getBoundingClientRect().top <= y) cur = id; });
        mark(cur);
    }
    let frame = 0;
    addEventListener('scroll', () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(spy); }, { passive: true });
    addEventListener('resize', measureTop, { passive: true });
    ['orDaybar', 'orHourbar'].forEach(id => $(id).addEventListener('click', e => {
        const a = e.target.closest('.or-dt');
        if (!a) return;
        e.preventDefault();
        goTo(targetOf(a));
    }));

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
    $('orReset').addEventListener('click', () => { S.cats = null; S.prods = null; render(); });
    // Une quantité (par produit ou par heure) ouvre les commandes de ce produit ce jour-là.
    const openProduct = e => {
        const b = e.target.closest('.or-q, .or-hp');
        if (!b) return;
        const p = b.dataset.p;
        S.prods = new Set([p]);
        if (S.cats && !S.cats.has(P[p].cat)) S.cats.add(P[p].cat);
        S.view = 'orders';
        render();
        requestAnimationFrame(() => goTo('or-d-' + b.dataset.d));
    };
    $('orMatrix').addEventListener('click', openProduct);
    $('orHours').addEventListener('click', openProduct);

    /* ── Relecture ──
       La tablette de la cuisine reste sur cet écran toute la journée. Sans
       relecture, elle montre les commandes telles qu'elles étaient à
       l'ouverture de la page : une commande prise à 17:44 n'apparaît jamais.
       Une minute suffit, et rien ne bouge tant que rien n'a changé — on ne
       redessine pas sous les doigts de quelqu'un qui lit sa liste. */
    const SPACING = 60000;
    const stamp = b => JSON.stringify([b.today, b.orders, b.products, b.categories]);
    let known = stamp(B), readAt = Date.now(), reading = false;

    function reread() {
        // Pas pendant qu'une liste à cocher est ouverte : on reprendra au tour suivant.
        if (reading || document.hidden || boxes.some(b => b.isOpen())) return;
        reading = true;
        fetch(B.root + '/ajax/orders/range?from=' + B.from + '&to=' + B.to,
            { headers: { Accept: 'application/json' }, cache: 'no-store', credentials: 'same-origin' })
            .then(r => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
            .then(d => {
                if (!d || !d.available || !d.book || !Array.isArray(d.book.orders)) return;
                readAt = Date.now();
                const fresh = stamp(d.book);
                if (fresh === known) return;
                known = fresh;
                B = d.book;
                $('orWithoutLines').dataset.count = d.without_lines ?? 0;
                index();
                keepKnownCats();
                prune();
                const y = scrollY;
                render();
                if (Math.abs(scrollY - y) > 1) scrollTo({ top: y, behavior: 'instant' });
            })
            .catch(() => { /* réseau de magasin : on retentera dans une minute */ })
            .then(() => { reading = false; });
    }

    setInterval(reread, SPACING);
    // Tablette rallumée, onglet repris : la liste est vieille de ce temps-là.
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && Date.now() - readAt >= SPACING) reread();
    });

    measureTop();
    render();
    if (/^#or-(d|hd|hh)-/.test(location.hash)) requestAnimationFrame(() => goTo(location.hash.slice(1)));
    else window.OrdersBack.restore();
})();
