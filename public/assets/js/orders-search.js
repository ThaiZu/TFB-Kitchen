/* Commandes (/orders), bouton « Rechercher » : les 5 dernières commandes passées,
   puis la recherche par nom de client. La liste (retraits des 30 derniers jours et
   des 90 suivants, la dernière passée en premier) est lue à chaque ouverture ; le
   reste se fait dans la page. Indépendant d'orders-range.js : marche aussi quand la
   période affichée n'a pas pu être chargée. */
(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const btn = $('orFind'), panel = $('orFindPanel');
    if (!btn || !panel) return;
    const input = $('orFindInput'), list = $('orFindList'), label = $('orFindLabel'), status = $('orFindStatus');

    const LAST = 5, SHOWN = 50;
    const T = JSON.parse($('orI18n').textContent);
    const lang = document.documentElement.lang || 'fr';
    const rules = new Intl.PluralRules(lang);
    const orders = n => (T['or_n_orders_' + rules.select(n)] ?? T.or_n_orders_other).replace('{n}', new Intl.NumberFormat(lang).format(n));
    const dayFmt = new Intl.DateTimeFormat(lang, { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });

    // Sans accents ni ponctuation : « d'hondt », « D’Hondt » et « Hélène » se tapent comme on veut.
    const words = s => s.toLowerCase().replace(/œ/g, 'oe').replace(/ł/g, 'l').normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);

    let data = null;      // null = en cours de lecture ; { error: true } = panne
    let request = 0;

    function load() {
        const mine = ++request;
        data = null;
        fetch(panel.dataset.root + '/ajax/orders/search', { headers: { Accept: 'application/json' }, cache: 'no-store' })
            .then(r => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
            .then(d => (d && d.available && Array.isArray(d.orders) ? d : Promise.reject(new Error('unavailable'))))
            .then(d => ({ today: d.today, orders: d.orders.map(o => ({ ...o, key: ' ' + words(o.client || '').join(' ') })) }))
            .catch(() => ({ error: true }))
            .then(d => { if (mine === request) { data = d; draw(); } });
    }

    // Les retraits à venir d'abord, le plus proche en tête ; puis les passés, le plus récent en tête.
    function find(query) {
        const at = o => o.date + ' ' + (o.time || '99:99');
        const hit = data.orders.filter(o => query.every(w => o.key.includes(w)));
        const next = hit.filter(o => o.date >= data.today).sort((a, b) => (at(a) < at(b) ? -1 : 1));
        const past = hit.filter(o => o.date < data.today).sort((a, b) => (at(a) > at(b) ? -1 : 1));
        return next.concat(past);
    }

    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
    function row(o) {
        const a = el('a', 'or-fr'), who = el('span');
        a.href = panel.dataset.root + '/orders/' + encodeURIComponent(o.id);
        const day = o.date === data.today ? T.or_today_short : dayFmt.format(new Date(o.date + 'T12:00:00Z'));
        who.append(el('strong', '', o.client || T.or_unknown_client), el('small', '', [day, o.time, '#' + o.id].filter(Boolean).join(' · ')));
        const side = el('span', 'or-side'), origin = T['or_origin_' + o.origin]; // absent si l'API ne dit pas d'où vient la commande
        side.append(el('span', 'or-st or-st-' + o.status, T['status_' + o.status] ?? o.status));
        if (origin) side.append(el('span', 'or-from or-from-' + o.origin, origin));
        a.append(who, side);
        return a;
    }

    function draw() {
        const query = words(input.value);
        label.hidden = query.length > 0;
        list.scrollTop = 0;
        const say = text => { list.replaceChildren(el('p', '', text)); status.textContent = text; };
        if (!data) return say(T.or_loading);
        if (data.error) return say(T.or_unavailable);
        const found = query.length ? find(query) : data.orders.slice(0, LAST);
        if (!found.length) return say(query.length ? T.or_no_result.replace('{q}', () => input.value.trim()) : '—');
        list.replaceChildren(...found.slice(0, SHOWN).map(row));
        if (found.length > SHOWN) list.append(el('p', 'or-more', '+ ' + orders(found.length - SHOWN)));
        status.textContent = query.length ? orders(found.length) : '';
    }

    function open() {
        input.value = '';
        panel.hidden = false;
        btn.setAttribute('aria-expanded', 'true');
        document.body.classList.add('or-find-open');
        load();
        draw();
        input.focus({ preventScroll: true });
    }
    function close(focusBtn) {
        if (panel.hidden) return;
        panel.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
        document.body.classList.remove('or-find-open');
        if (focusBtn) btn.focus({ preventScroll: true });
    }

    btn.addEventListener('click', () => (panel.hidden ? open() : close(true)));
    panel.querySelector('.or-lb-x').addEventListener('click', () => close(true));
    document.addEventListener('click', e => { if (!panel.contains(e.target) && !btn.contains(e.target)) close(false); });
    panel.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(true); } });
    input.addEventListener('input', draw);
    // Entrée mène au premier résultat ; sur tablette, cela referme aussi le clavier.
    input.addEventListener('keydown', e => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const first = list.querySelector('.or-fr');
        first ? first.focus() : input.blur();
    });
    list.addEventListener('touchmove', () => input.blur(), { passive: true });
})();
