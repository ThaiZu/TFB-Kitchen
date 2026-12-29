/* Créer ou modifier une commande : le client, les produits par rayon, le retrait. Les données arrivent dans #ofData.
   Les lignes (S.lines) sont la commande ; les tuiles, le ticket et le total se redessinent à partir d'elles. */
(function () {
    'use strict';
    const data = JSON.parse(document.getElementById('ofData').textContent), T = data.text, edit = data.order;
    const $ = id => document.getElementById(id), lang = document.documentElement.lang || 'fr';
    const el = (tag, cls, ...inside) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...inside.filter(x => x != null && x !== '')); return n; };
    const button = (cls, ...inside) => { const b = el('button', cls, ...inside); b.type = 'button'; return b; };
    const plain = v => String(v ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    const cents = v => Math.round((v + Number.EPSILON) * 100) / 100;
    const money = v => {
        const amount = cents(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '\u00a0');
        return lang === 'nl' ? data.currency + '\u00a0' + amount : amount + '\u00a0' + data.currency; // en néerlandais, le signe passe devant, comme en Vente
    };
    const plural = new Intl.PluralRules(lang);
    const pieces = n => (T.pieces[plural.select(n)] || T.pieces.other).replace('{n}', Kit.number(n));
    const open = step => document.querySelector(`.kux-section-nav a[href="#kux-section-order-${step}"]`).click();
    const say = (kind, text) => { const m = Kit.message(kind, text, { into: '#orderFormMessage' }); if (text) m.scrollIntoView({ block: 'nearest' }); };

    const products = data.products, product = id => products.find(p => String(p.id) === String(id).split(':')[0]);
    const [day = '', clock = ''] = String(edit?.pickup ?? '').replace('T', ' ').split(' ');
    const S = {
        client: null, shelf: null, day, hour: clock.slice(0, 5), comment: edit?.comment ?? '', sending: false, done: false, tried: false,
        // was : ce que la commande contenait, pour rendre le même montant tant que la quantité ne bouge pas.
        lines: (edit?.lines ?? []).map(l => ({ ...l, was: { q: l.q, total: l.total, discount: l.discount } })),
    };

    /* ---- Lignes ---- */
    // Une portion (1/2, 1/4…) a sa tuile et son compte, à côté du produit entier : « 7 » et « 7:12 ».
    const keyOf = l => l.id + (l.portion ? ':' + l.portion : ''), before = id => edit?.lines.find(l => keyOf(l) === String(id));
    const linesOf = id => S.lines.filter(l => keyOf(l) === String(id));
    const count = id => linesOf(id).reduce((n, l) => n + l.q, 0);
    const total = l => l.was ? (l.q === l.was.q ? l.was.total : l.was.q ? cents(l.was.total / l.was.q * l.q) : cents(l.price * l.q)) : cents((l.price ?? 0) * l.q);
    // Une remise suit la quantité quand elle porte sur toute la ligne ; sinon elle vaut par pièce et ne bouge pas.
    const discount = l => !l.was?.discount ? 0 : l.q !== l.was.q && Math.abs(l.price * l.was.q - l.was.total - l.was.discount) < .015 ? cents(l.was.discount / l.was.q * l.q) : l.was.discount;
    const sum = () => cents(S.lines.reduce((n, l) => n + total(l), 0));
    function setCount(id, wanted) {
        const mine = linesOf(id);
        let gap = (mine[0]?.kg ? wanted : Math.round(wanted)) - count(id);
        if (!mine.length && gap > 0) {
            const old = before(id), p = product(id);
            // Un produit de la commande retiré puis remis retrouve son prix et sa note.
            S.lines.push(old ? { ...old, q: gap, was: { q: old.q, total: old.total, discount: old.discount } }
                : { id: p.id, name: p.name, q: gap, price: p.price, weight: p.weight, tax: p.tax });
        } else for (const l of mine.reverse()) { // le même produit sur deux lignes (deux notes) : la dernière bouge d'abord
            const q = Math.max(0, Math.round((l.q + gap) * 1000) / 1000);
            gap -= q - l.q; l.q = q;
            if (!q) S.lines.splice(S.lines.indexOf(l), 1);
            if (Math.abs(gap) < .0005) break;
        }
        changed();
    }

    const body = () => ({
        // Une commande du site peut ne pas avoir de fiche client : on n'en invente pas une.
        ...(S.client?.id ? { id_client: Number(S.client.id) } : {}),
        pick_up_datetime: S.day && S.hour ? `${S.day} ${S.hour}:${S.day === day && S.hour === clock.slice(0, 5) ? clock.slice(6, 8) || '00' : '00'}` : '',
        comment: S.comment,
        products: S.lines.map(l => ({
            id_product: Number(l.id), name: l.name ?? product(l.id)?.name ?? '', weight: l.weight || product(l.id)?.weight || 0, item_tax_perc: l.tax ?? product(l.id)?.tax ?? undefined,
            item_discount_value: discount(l), quantity: l.q, unit_gross_price: l.price ?? 0, total_gross_value_after_discount: total(l),
            ...(l.note ? { note: l.note } : {}), ...(l.portion ? { id_product_portion: l.portion } : {}),
        })),
    });
    let kept = '';
    const dirty = () => !S.done && (edit ? JSON.stringify(body()) !== kept : S.lines.length > 0);

    /* ---- Le client ---- */
    const company = c => String(c.is_b2b ?? 0) === '1';
    const nameOf = c => (company(c) && c.company_name || `${c.name ?? ''} ${c.surname ?? ''}`.trim() || c.phone || T.noName).trim();
    const SHOWN = 20;
    // Chaque mot doit être trouvé ; un numéro se trouve avec ou sans ses espaces.
    function found(query) {
        const words = plain(query).split(/\s+/).filter(Boolean), digits = query.replace(/\D/g, ''), number = digits.length > 1 && !/[a-z]/i.test(query);
        return data.clients.filter(c => number ? [c.phone, c.tax_number].some(v => String(v ?? '').replace(/\D/g, '').includes(digits))
            : words.every(w => plain([c.phone, c.name, c.surname, c.company_name, c.tax_number].join(' ')).includes(w)));
    }
    function drawClients() {
        const list = found($('clientSearch').value), first = S.client && list.includes(S.client) ? [S.client] : [];
        $('clientList').replaceChildren(...[...first, ...list.filter(c => c !== S.client)].slice(0, SHOWN).map(c => {
            const b = button('k-row', el('b', 'k-grow', nameOf(c)), el('span', 'k-grey', nameOf(c) === c.phone ? '' : c.phone));
            b.setAttribute('aria-pressed', String(c === S.client));
            b.addEventListener('click', () => choose(c));
            return b;
        }), ...(!list.length ? [el('p', 'k-empty', T.noClient)] : list.length > SHOWN ? [el('p', 'k-empty', T.moreClients)] : []));
    }
    function pick(c) {
        S.client = c;
        if (edit) $('ofTitle').textContent = c ? nameOf(c) : $('ofTitle').textContent;
        else $('ofClientTab').textContent = c ? nameOf(c) : T.client;
        drawClients(); changed();
    }
    const choose = c => { pick(c); open('products'); };

    $('clientSearch').addEventListener('input', drawClients);
    const creating = show => { $('createClientForm').hidden = !show; $('showClientForm').setAttribute('aria-expanded', String(show)); };
    $('showClientForm').addEventListener('click', () => { creating($('createClientForm').hidden); if (!$('createClientForm').hidden) $('clientPhone').focus(); });
    $('createClientForm').addEventListener('submit', async e => {
        e.preventDefault();
        const note = (kind, text) => Kit.message(kind, text, { into: '#clientFormMessage' }), form = e.target, value = id => $(id).value.trim();
        const who = { name: value('clientName'), surname: value('clientSurname'), phone: value('clientPhone'), email: value('clientEmail') };
        note('error', '');
        if (!who.phone) { note('error', T.needPhone); return $('clientPhone').focus(); }
        $('addClientBtn').disabled = true;
        let answer = null;
        try {
            answer = await api('/ajax/clients', { method: 'POST', data: { id_main_shop: data.shop, is_b2b: 0, company_name: '', tax_number: '', can_deferral: 0, street: '', street_number: '', city: '', zip: '', comment: '', payment_terms: 0, personal_discount_percent: 0, ...who } });
        } catch { /* réseau coupé : même message */ }
        $('addClientBtn').disabled = false;
        if (!answer?.ok || answer.status !== 'success') return note('error', T.clientFailed);
        const id = answer.inserted_id ?? answer.data?.inserted_id ?? answer.data?.insertedId;
        if (id == null) return note('warn', T.clientLost);
        const c = { id, is_b2b: 0, ...who };
        data.clients.push(c); form.reset(); creating(false); $('clientSearch').value = '';
        choose(c);
    });

    /* ---- Les produits ---- */
    const shelfOf = p => p.shelf || T.others, shelves = [...new Set(products.map(shelfOf))].sort((a, b) => (a === T.others) - (b === T.others));
    const picture = src => { const box = el('span', 'of-pic'); if (src) { const img = el('img'); img.src = src; img.alt = ''; img.loading = 'lazy'; img.onerror = () => img.remove(); box.append(img); } return box; };
    const noPrice = () => { const n = el('span', 'k-state is-warn of-np'); n.append(Kit.icon('alert-triangle', 16), T.noPrice); return n; };
    const priceOf = id => (linesOf(id)[0] ?? before(id) ?? product(id)).price || 0;
    function tile(id) {
        const line = linesOf(id)[0] ?? before(id), p = line ?? product(id), box = el('div', 'of-prod'), name = (p.name ?? '') + (p.part ? ' · ' + p.part : '');
        const add = button('of-add', picture(product(id)?.image), el('strong', '', name));
        const draw = () => {
            const n = count(id), price = priceOf(id), had = box.contains(document.activeElement), now = box.querySelector('.k-step');
            box.dataset.count = n;
            // Le même compteur reste en place : le clavier garde sa touche, et le nombre qu'on écrit ne bouge pas sous les doigts.
            if (n && now) { if (!now.querySelector('input').matches(':focus')) Kit.step(now, n); return; }
            add.querySelectorAll('.of-buy,.of-np').forEach(x => x.remove());
            now?.remove();
            add.setAttribute('aria-label', `${name}, ${price ? money(price) : T.noPrice}`);
            if (!n) { const plus = el('i', '', Kit.icon('plus')); add.append(el('span', 'of-buy', price ? el('b', '', money(price)) : noPrice(), plus)); if (had) add.focus({ preventScroll: true }); return; }
            if (!price) add.append(noPrice());
            const step = Kit.stepper({ value: n, step: line?.kg ? .1 : 1, name, input: true, onChange: v => { setCount(id, v); if (count(id)) Kit.step(step, count(id)); } });
            // Le total et « Enregistrer » suivent la frappe : le bouton est déjà allumé quand le doigt y va. Un champ vidé attend la suite.
            step.addEventListener('input', e => { const v = Number(e.target.value.replace(/\s/g, '').replace(',', '.')); if (v > 0 && linesOf(id).length === 1) setCount(id, v); });
            box.append(step);
        };
        box.dataset.id = id; box.append(add); box.redraw = draw; draw();
        add.addEventListener('click', () => { setCount(id, count(id) + (line?.kg ? .1 : 1)); });
        return box;
    }
    const grid = tiles => el('div', 'of-tiles', ...tiles), title = text => { const h = el('h2', 'k-h2', text); h.tabIndex = -1; return h; };
    function shelfTile(name) {
        const b = button('of-prod of-shelf', picture(products.find(p => shelfOf(p) === name && p.image)?.image), el('strong', '', name));
        b.addEventListener('click', () => go(name));
        return b;
    }
    function go(shelf) {
        S.shelf = shelf; drawProducts();
        const h = $('ofShelves').querySelector('h2');
        const top = $('kux-section-order-products').getBoundingClientRect().top - document.querySelector('.kux-section-nav').getBoundingClientRect().bottom - 8;
        if (top < 0) scrollBy({ top, behavior: 'instant' });
        h?.focus({ preventScroll: true });
    }
    // Ce qui est dans la commande a ses tuiles : en premier quand on modifie, sous les rayons quand on la crée.
    const inOrder = () => { const chosen = [...new Set([...(edit?.lines ?? []), ...S.lines].map(keyOf))]; return chosen.length ? [title(T.inOrder), grid(chosen.map(tile))] : []; };
    function drawProducts() {
        const q = plain($('productSearch').value), box = $('ofShelves');
        if (q) {
            const hits = products.filter(p => q.split(/\s+/).every(w => plain(p.name).includes(w)));
            return box.replaceChildren(hits.length ? grid(hits.map(p => tile(p.id))) : el('p', 'k-empty', T.noProduct));
        }
        if (S.shelf !== null) {
            const back = button('k-ib', Kit.icon('chevron-left')); back.setAttribute('aria-label', T.back); back.addEventListener('click', () => go(null));
            return box.replaceChildren(el('div', 'of-shelfbar', back, title(S.shelf)), grid(products.filter(p => shelfOf(p) === S.shelf).map(p => tile(p.id))));
        }
        const all = !products.length ? [Kit.message('error', T.noProducts, { action: { onClick: () => location.reload() } })] : [grid(shelves.length > 1 ? shelves.map(shelfTile) : products.map(p => tile(p.id)))];
        const mine = shelves.length > 1 || edit ? inOrder() : [];
        box.replaceChildren(...(edit ? [...mine, ...(mine.length ? [title(T.allProducts)] : []), ...all] : [...all, ...mine]));
    }
    $('productSearch').addEventListener('input', () => { S.shelf = null; drawProducts(); });

    /* ---- Le ticket et la barre ---- */
    function drawTicket() {
        $('ofTicket').replaceChildren(...S.lines.map(l => {
            const free = !(l.price > 0 || total(l) > 0), b = button('', el('b', '', Kit.number(l.q) + (l.kg ? '\u00a0kg' : '') + (l.part ? ' × ' + l.part : '')), el('span', '', l.name ?? product(l.id)?.name ?? '', l.note ? el('small', '', l.note) : '', free ? noPrice() : ''), el('em', '', free ? '' : money(total(l))));
            b.addEventListener('click', () => { // la ligne ramène à sa tuile, où l'on change la quantité
                const p = product(l.id); $('productSearch').value = ''; go(p && !l.portion && shelves.length > 1 ? shelfOf(p) : null);
                const t = $('ofShelves').querySelector(`[data-id="${CSS.escape(keyOf(l))}"]`); t?.scrollIntoView({ block: 'nearest' }); t?.querySelector('input,button')?.focus({ preventScroll: true });
            });
            return el('li', '', b);
        }));
        const n = S.lines.reduce((a, l) => a + (l.kg ? 0 : l.q), 0);
        $('ofPieces').textContent = n || !S.lines.length ? pieces(n) : '';
        $('ofTotal').textContent = money(sum());
        $('orderRecap').textContent = [S.client && nameOf(S.client), money(sum())].filter(Boolean).join(', ');
    }

    /* ---- Le jour et l'heure ---- */
    const HOURS = ['08:00', '09:00', '10:00', '11:00', '12:00', '14:00', '16:00', '17:00'];
    const pad = n => String(n).padStart(2, '0'), iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const today = JSON.parse($('kitData').textContent).today, days = [0, 1, 2, 3, 4, 5, 6].map(n => { const d = new Date(today + 'T12:00'); d.setDate(d.getDate() + n); return iso(d); });
    const now = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
    const gone = h => S.day === today && h <= now() && !(S.day === day && h === clock.slice(0, 5));
    const week = d => { const w = new Intl.DateTimeFormat(lang, { weekday: 'short', timeZone: 'UTC' }).format(new Date(d + 'T12:00Z')).replace(/\.$/, ''); return w[0].toUpperCase() + w.slice(1) + (lang === 'fr' ? '.' : ''); };
    const cell = (on, label, act, ...inside) => { const b = button('', ...inside); if (label) b.setAttribute('aria-label', label); b.setAttribute('aria-pressed', String(on)); b.addEventListener('click', act); return b; };
    // Une autre date, une autre heure : le calendrier de l'appareil s'ouvre d'un coup, rien ne change tant qu'on n'a pas choisi.
    function other(type, label, on, value, face, set) {
        const input = el('input'); Object.assign(input, { type, value }); input.setAttribute('aria-label', label);
        if (type === 'date') input.min = today;
        input.addEventListener('click', () => { try { input.showPicker(); } catch { /* le champ s'ouvre seul */ } });
        input.addEventListener('change', () => { if (input.value) set(input.value); });
        return el('label', on ? 'on' : '', ...face, input);
    }
    const setDay = d => { S.day = d; if (gone(S.hour)) S.hour = ''; drawWhen(); changed(); };
    const setHour = h => { S.hour = h; drawWhen(); changed(); };
    function drawWhen() {
        const far = S.day && !days.includes(S.day), odd = S.hour && !HOURS.includes(S.hour);
        $('ofDays').replaceChildren(...days.map(d => cell(d === S.day, Kit.dateTitle(d), () => setDay(d), el('small', '', d === today ? T.today : week(d)), String(+d.slice(8)))),
            other('date', T.otherDay, far, S.day, far ? [el('small', '', week(S.day)), `${+S.day.slice(8)}/${+S.day.slice(5, 7)}`] : [Kit.icon('calendar', 22)], setDay));
        $('ofHours').replaceChildren(...HOURS.filter(h => !gone(h)).map(h => cell(h === S.hour, '', () => setHour(h), h.replace(/^0/, ''))),
            other('time', T.otherHour, odd, S.hour, [odd ? S.hour.replace(/^0/, '') : Kit.icon('clock', 22)], setHour));
    }
    $('orderComment').value = S.comment.replace(/\s*\n\s*/g, ' ');
    $('orderComment').addEventListener('input', e => { S.comment = e.target.value; changed(); });

    /* ---- Enregistrer ---- */
    const save = $('submitOrderBtn'), saveLabel = save.textContent;
    function changed() {
        say('error', '');
        document.querySelectorAll('.of-prod[data-id]').forEach(t => { if (Number(t.dataset.count) !== count(t.dataset.id)) t.redraw(); });
        drawTicket();
        if ($('toPickup')) $('toPickup').disabled = !S.lines.length;
        if (edit) save.disabled = S.sending || !dirty();
    }
    // Éteint dès le premier appui, et la page avec lui : ce qui part est ce qu'on voit.
    function sending(on) {
        S.sending = on; save.disabled = on; save.textContent = on ? T.sending : saveLabel;
        document.querySelectorAll('.of-steps,.kux-section-nav').forEach(x => { x.inert = on; });
    }
    save.addEventListener('click', async () => {
        if (S.sending) return;
        const miss = !S.client && !edit ? ['customer', T.needClient] : !S.lines.length ? ['products', T.needProduct] : !S.day || !S.hour ? ['pickup', T.needWhen] : null;
        if (miss) { open(miss[0]); return say('warn', miss[1]); }
        say('error', ''); sending(true);
        let answer = null;
        try { answer = await api('/ajax/client-orders' + (edit ? '/' + edit.id : ''), { method: edit ? 'PATCH' : 'POST', data: S.tried ? { ...body(), retry: true } : body() }); } catch { /* réseau coupé : même message */ }
        if (!answer?.ok || answer.status !== 'success') {
            // La réponse a pu se perdre après l'enregistrement : au prochain essai, le serveur cherche d'abord la commande.
            S.tried = !edit;
            sending(false);
            return say('error', answer?.without_shift ? T.shift : answer?.closed ? T.closed : T.failed);
        }
        S.done = true;
        const id = edit?.id ?? answer.inserted_id ?? answer.data?.inserted_id;
        if (!edit && id) OrdersBack.created(id);
        OrdersBack.saved(id);
        location.replace(id ? `${data.root}/orders/${id}` : OrdersBack.to('new', document.getElementById('of').dataset.list));
    });
    $('toPickup')?.addEventListener('click', () => open('pickup'));

    /* ---- Quitter sans enregistrer : une question ---- */
    document.addEventListener('click', e => {
        const a = e.target.closest?.('a[href]');
        if (!a || !dirty() || e.ctrlKey || e.metaKey || e.shiftKey || a.target === '_blank' || a.getAttribute('href').startsWith('#')) return;
        e.preventDefault(); e.stopPropagation();
        Kit.drawer({ title: T.leave, body: T.leaveText, side: 'center', foot: [{ label: T.quit, onClick: () => { S.done = true; location.assign(a.href); } }, { label: T.stay, primary: true, close: true }] });
    }, true);
    addEventListener('beforeunload', e => { if (dirty()) e.preventDefault(); });
    // Revenue par le bouton Précédent du navigateur : une commande déjà partie se recharge, une saisie en cours reste.
    addEventListener('pageshow', e => { if (e.persisted && (S.sending || S.done)) location.reload(); });

    drawWhen(); drawProducts();
    // Un client absent de la liste garde son numéro et son nom : le modifier n'est pas obligatoire.
    const own = edit && data.clients.find(c => String(c.id) === String(edit.client));
    if (edit && !own) S.client = { id: edit.client, name: $('ofTitle').textContent };
    pick(own || S.client);
    kept = JSON.stringify(body());
    changed();
    // On modifie presque toujours une quantité. L'étape reste hors de l'adresse : la page descendrait sous son titre.
    if (edit) { open('products'); document.activeElement?.blur(); history.replaceState(history.state, '', location.pathname); }
})();
