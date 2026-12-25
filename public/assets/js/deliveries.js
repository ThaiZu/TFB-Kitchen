(() => {
    'use strict';
    const rows = [...document.querySelectorAll('.dl-line')];
    const picker = document.getElementById('dlPallet');
    const hint = document.getElementById('dlPalletHint');
    const tabs = document.querySelector('.dl-tabs');
    const overview = document.getElementById('kux-section-pallets');
    const t = picker ? JSON.parse(picker.closest('[data-pallet-text]')?.dataset.palletText || '{}') : {};
    const entry = Boolean(document.querySelector('.dl-entry'));
    const number = (n, signed = false) => Kit.number(n, {decimals: 0, signed});
    const scanError = document.getElementById('dlPalletError');
    let selected = 'all';
    let pallets = [];

    const palletOf = row => row.dataset.pallet || 'unassigned';
    const received = row => {
        const input = row.querySelector('input');
        return Number(input ? input.value : row.querySelector('.dl-received')?.dataset.value || 0);
    };
    const present = () => rows.filter(row => row.isConnected);
    const categoryOf = row => row.closest('.dl-group')?.querySelector('.dl-group-title')?.textContent.trim() || t.uncategorized;

    function applyPalletFilter() {
        const shown = present().filter(row => selected === 'all' || palletOf(row) === selected);
        for (const row of present()) {
            row.hidden = !shown.includes(row);
            // The pallet name on each line is only useful when every pallet is listed.
            row.querySelector('[data-pallet-label]').hidden = !pallets.length || selected !== 'all';
        }
        for (const button of picker.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.value === selected));
        const total = present().length;
        hint.textContent = selected === 'all' ? '' : t.shown.replace('{shown}', number(shown.length)).replace('{total}', number(total));
    }

    function choosePallet(value) {
        if (scanError) scanError.hidden = true;
        selected = value;
        applyPalletFilter();
        // Up to a dozen pallets: bring the chosen tile into the swipe row.
        const button = picker.querySelector(`[data-value="${CSS.escape(value)}"]`);
        if (!button) return;
        const left = button.offsetLeft - picker.offsetLeft, right = left + button.offsetWidth;
        if (left < picker.scrollLeft) picker.scrollTo({left, behavior: 'smooth'});
        else if (right > picker.scrollLeft + picker.clientWidth) picker.scrollTo({left: right - picker.clientWidth, behavior: 'smooth'});
    }

    function refreshPallets() {
        const labels = new Map();
        for (const row of present()) {
            const id = palletOf(row);
            if (!labels.has(id)) labels.set(id, id === 'unassigned' ? t.unassigned : row.querySelector('[data-pallet-label]').textContent.trim());
        }
        const real = [...labels.keys()].filter(id => id !== 'unassigned');
        pallets = real.length ? [...real.sort((a, b) => a.length - b.length || a.localeCompare(b)), ...(labels.has('unassigned') ? ['unassigned'] : [])] : [];
        picker.replaceChildren();
        for (const id of ['all', ...pallets]) {
            const button = document.createElement('button');
            button.type = 'button';
            button.dataset.value = id;
            const name = document.createElement('strong');
            name.textContent = id === 'all' ? t.all : labels.get(id);
            button.append(name);
            // Under each pallet of a received delivery: only the product categories it holds.
            if (id !== 'all' && !entry) {
                const categories = [...new Set(present().filter(row => palletOf(row) === id).map(categoryOf))];
                const list = document.createElement('small');
                list.textContent = categories.join(', ');
                list.title = list.textContent;
                button.append(list);
            }
            picker.append(button);
        }
        if (selected !== 'all' && !pallets.includes(selected)) selected = 'all';
        picker.parentElement.hidden = !pallets.length;
        if (tabs) {
            tabs.hidden = !pallets.length;
            if (!pallets.length && !overview.hidden) tabs.querySelector('a').click();
        }
        applyPalletFilter();
        renderOverview();
    }

    // Second page: each pallet, its categories and their products.
    function renderOverview() {
        if (!overview || !pallets.length) return;
        const all = present();
        const cell = (tag, text, className) => { const node = document.createElement(tag); node.textContent = text; if (className) node.className = className; return node; };
        const headings = first => {
            const row = document.createElement('tr');
            row.append(cell('th', first), cell('th', t.ordered), cell('th', t.received), cell('th', t.difference));
            for (const th of row.children) th.scope = 'col';
            const thead = document.createElement('thead');
            thead.append(row);
            return thead;
        };
        const line = row => {
            const tr = document.createElement('tr');
            const name = document.createElement('th');
            name.scope = 'row';
            name.append(cell('strong', row.querySelector('.dl-product strong').textContent), cell('small', row.querySelector('.dl-product small').textContent));
            const got = received(row), diff = got - Number(row.dataset.ordered);
            tr.append(name, cell('td', number(row.dataset.ordered)), cell('td', number(got)), cell('td', number(diff, true), diff ? 'is-different' : 'is-equal'));
            return tr;
        };
        const cards = pallets.map(id => {
            const lines = all.filter(row => palletOf(row) === id);
            const card = document.createElement('section');
            card.className = entry ? 'k-list dl-ov-pallet' : 'dl-ov-pallet';
            card.setAttribute('aria-labelledby', `dlOv-${id}`);
            const head = document.createElement('header');
            const title = cell('h2', picker.querySelector(`[data-value="${CSS.escape(id)}"] strong`).textContent, 'k-h2');
            title.id = `dlOv-${id}`;
            const open = cell('button', t.open, 'k-btn');
            open.type = 'button';
            open.addEventListener('click', () => {
                choosePallet(id);
                tabs.querySelector('a[href="#kux-section-lines"]').click();
                // Land on the first line of this pallet, clear of the sticky bars.
                const first = lines.find(row => row.isConnected);
                const target = first?.querySelector('input') || first;
                if (!first) return;
                const top = first.getBoundingClientRect().top - tabs.getBoundingClientRect().bottom - 12;
                scrollBy({top});
                if (target === first) first.tabIndex = -1;
                target.focus({preventScroll: true});
            });
            const text = document.createElement('div');
            text.append(title);
            head.append(text, open);
            card.append(head);
            const groups = new Map();
            for (const row of lines) {
                const category = categoryOf(row);
                if (!groups.has(category)) groups.set(category, []);
                groups.get(category).push(row);
            }
            if (entry) {
                // Reception under way: one table, the columns named once on the first category line.
                const table = document.createElement('table');
                table.append(cell('caption', title.textContent, 'visually-hidden'));
                [...groups].forEach(([category, items], index) => {
                    const body = document.createElement('tbody');
                    if (index) {
                        const row = document.createElement('tr'), th = cell('th', category, 'dl-group-title');
                        th.colSpan = 4;
                        row.append(th);
                        body.append(row);
                    } else table.append(headings(category));
                    body.append(...items.map(line));
                    table.append(body);
                });
                card.append(table);
                return card;
            }
            for (const [category, items] of groups) {
                card.append(cell('h3', category, 'dl-group-title'));
                const table = document.createElement('table'), body = document.createElement('tbody');
                table.append(cell('caption', category, 'visually-hidden'), headings(t.product_col), body);
                body.append(...items.map(line));
                card.append(table);
            }
            return card;
        });
        if (entry) { overview.replaceChildren(...cards); return; }
        const totals = document.createElement('div');
        totals.className = 'dl-ov-totals';
        const differing = all.filter(row => received(row) !== Number(row.dataset.ordered)).length;
        for (const [value, label] of [[pallets.filter(id => id !== 'unassigned').length, t.pallets], [all.length, t.products], [all.reduce((sum, row) => sum + Number(row.dataset.ordered), 0), t.ordered_packs], [differing, t.differing]]) {
            const tile = document.createElement('div');
            tile.append(cell('strong', number(value)), cell('span', label));
            totals.append(tile);
        }
        overview.replaceChildren(totals, ...cards);
    }

    function setupPalletScanner() {
        const scan = document.getElementById('dlPalletScan');
        if (!scan) return;
        const code = document.getElementById('dlPalletCode');
        const dialog = document.getElementById('dlCamera');
        const camera = document.getElementById('dlCameraStart');
        const video = dialog.querySelector('video');
        const fail = message => {
            scanError.textContent = message;
            scanError.hidden = false;
        };
        function lookup(value) {
            // Compare WDT pallet IDs as strings, including numbers too large for JS.
            const id = value.trim();
            if (!/^[1-9][0-9]{0,63}$/.test(id) || !pallets.includes(id)) {
                fail(t.unknown);
                code.focus();
                code.select();
                return;
            }
            choosePallet(id);
            code.value = '';
            // Keep the scanner field ready for the next USB/Bluetooth code.
            code.focus({preventScroll: true});
        }
        // USB/Bluetooth readers submit the code with Enter outside the receipt form.
        code.addEventListener('keydown', event => {
            if (event.key === 'Enter' && !event.isComposing) {
                event.preventDefault();
                lookup(code.value);
            }
        });
        scan.addEventListener('submit', event => {
            event.preventDefault();
            lookup(code.value);
        });
        if (!window.KitchenCodeScanner || !dialog.showModal) {
            camera.hidden = true;
            return;
        }
        const scanner = window.KitchenCodeScanner.create({
            video, zxingSrc: video.dataset.zxing,
            onCode(value) {
                dialog.close();
                lookup(value);
            }
        });
        camera.addEventListener('click', async () => {
            scanError.hidden = true;
            dialog.showModal();
            try {
                await scanner.start();
            } catch {
                if (dialog.open) {
                    dialog.close();
                    fail(t.camera_error);
                    code.focus();
                    code.select();
                }
            }
        });
        dialog.querySelector('button').addEventListener('click', () => dialog.close());
        dialog.addEventListener('close', () => scanner.stop());
        window.addEventListener('pagehide', () => { if (dialog.open) dialog.close(); scanner.stop(); });
    }

    if (picker) {
        setupPalletScanner();
        picker.addEventListener('click', event => {
            const button = event.target.closest('button[data-value]');
            if (button) choosePallet(button.dataset.value);
        });
        refreshPallets();
        document.getElementById('dlForm').addEventListener('input', renderOverview);
        // Browser validation needs to focus the invalid quantity, including on another pallet.
        document.getElementById('dlForm').addEventListener('invalid', event => {
            if (event.target.closest('.dl-line[hidden]')) choosePallet('all');
        }, true);
    }
    const dataNode = document.getElementById('dlData');
    if (!dataNode) return;
    const {root, order, messages: m} = JSON.parse(dataNode.textContent);
    const byId = id => document.getElementById(id);
    const form = byId('dlForm'), fieldset = form.querySelector('fieldset'), save = byId('dlSave');
    if (!save) return;
    const check = byId('dlCheck'), dialog = byId('dlConfirm'), title = byId('dlConfirmTitle'), issues = byId('dlIssues'), confirmText = byId('dlConfirmText'), confirmSave = byId('dlConfirmSave');
    const date = byId('dlDate'), time = byId('dlTime');
    let pending = null, busy = false, confirmedExclusion = false, uncertain = false, dirty = false;

    const count = (n, name) => m[name + (n === 1 ? '_one' : '_many')].replace('{n}', number(n));
    const node = (tag, className, text = '') => { const made = document.createElement(tag); if (className) made.className = className; made.textContent = text; return made; };
    const show = (text, kind = 'error') => { Kit.message(kind, text, {into: '#dlNotice'}); byId('dlNotice').scrollIntoView({block: 'nearest'}); };
    // The date and time stand in the page head, outside the fieldset.
    const lock = locked => { fieldset.disabled = locked; date.disabled = locked; time.disabled = locked; };
    // Ce qui part est gardé tant que la réponse n'est pas sûre : « Vérifier la livraison » recharge la page, et
    // si la livraison attend toujours, tout est encore là. Une autre version de l'envoi a d'autres quantités.
    const draftKey = `kitchen:delivery:${order.id}:${order.shipment_revision}`;
    const draft = JSON.parse(sessionStorage.getItem(draftKey) || 'null');
    let shiftOver = false;

    function summary() {
        let packs = 0;
        const different = [];
        for (const row of rows) {
            const quantity = Number(row.querySelector('input').value), diff = quantity - Number(row.dataset.ordered);
            packs += Number.isFinite(quantity) ? quantity : 0;
            if (diff) different.push(row);
            const output = row.querySelector('output');
            output.textContent = number(diff, true);
            output.classList.toggle('is-different', diff !== 0);
        }
        byId('dlSummary').textContent = count(packs, 'packs') + (different.length ? ', ' + count(different.length, 'diff') : '');
        return {packs, different};
    }
    for (const row of rows) {
        const input = row.querySelector('input');
        input.addEventListener('input', () => { dirty = true; summary(); });
        for (const button of row.querySelectorAll('[data-step]')) button.addEventListener('click', () => {
            input.value = String(Math.round(Math.max(0, Math.min(99999999, Number(input.value || 0) + Number(button.dataset.step)))));
            input.dispatchEvent(new Event('input', {bubbles: true}));
        });
    }
    if (draft) {
        [date.value, time.value] = draft.delivered_on.split('T');
        for (const row of rows) row.querySelector('input').value = draft.quantities[row.dataset.key] ?? row.querySelector('input').value;
        dirty = true;
        renderOverview();
    }
    summary();
    for (const field of [date, time]) field.addEventListener('input', () => { dirty = true; });

    // The window names each product that differs, or says that everything is there.
    function review({packs, different}) {
        title.textContent = m.confirm_title.replace('{packs}', count(packs, 'packs'));
        issues.replaceChildren(...different.map(row => {
            const quantity = Number(row.querySelector('input').value), ordered = Number(row.dataset.ordered), item = node('li', 'k-row');
            item.append(node('b', 'k-grow', row.querySelector('.dl-product strong').textContent.replaceAll(' %', '\u00a0%')),
                node('span', 'k-num k-grey', m.of_ordered.replace('{n}', number(quantity)).replace('{total}', number(ordered))),
                node('span', 'k-num dl-gap', number(quantity - ordered, true)));
            return item;
        }));
        if (!different.length) {
            const item = node('li', 'k-row dl-complete');
            item.append(Kit.icon('check', 20), node('span', '', m.all_complete));
            issues.append(item);
        }
        confirmText.textContent = m.confirm_hint;
        confirmSave.textContent = m.confirm_receipt;
    }

    form.addEventListener('submit', event => {
        event.preventDefault();
        if (busy || uncertain || !form.reportValidity()) return;
        const quantities = Object.fromEntries(rows.map(row => [row.dataset.key, row.querySelector('input').value]));
        pending = {shipment_revision: order.shipment_revision, delivered_on: date.value + 'T' + time.value, quantities};
        confirmedExclusion = false;
        review(summary());
        Kit.open(dialog);
    });
    function lockForCheck(text) { uncertain = true; lock(true); check.hidden = false; show(text); }
    function showReceipt(excluded) {
        const excludedIndexes = new Set(excluded.map(line => line.line_index));
        rows.forEach((row, index) => {
            // Lines may be grouped by category: match the API position, not the screen order.
            if (excludedIndexes.has(row.dataset.index === undefined ? index : Number(row.dataset.index))) { row.remove(); return; }
            const quantity = row.querySelector('input').value, value = node('strong', 'dl-received', number(quantity));
            value.dataset.value = quantity;
            row.querySelector('.k-step').replaceWith(value);
        });
        if (excludedIndexes.size && picker) refreshPallets();
        const when = byId('dlDateFields');
        when.querySelectorAll('input').forEach(input => input.remove());
        when.classList.add('is-done');
        when.append(node('strong', '', Kit.dateShort(pending.delivered_on, {time: true})));
        const state = document.querySelector('.dl-head .k-state');
        state.className = 'k-state is-ok';
        state.textContent = m.status_DELIVERED;
        document.querySelector('.dl-actions').remove();
        dialog.remove();
    }
    async function receive() {
        if (busy || !pending) return;
        busy = true;
        confirmSave.disabled = true;
        Kit.close(dialog, true);
        lock(true);
        sessionStorage.setItem(draftKey, JSON.stringify(pending));
        show(m.saving, 'info');
        const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 45000);
        try {
            const response = await fetch(`${root}/ajax/deliveries/${order.id}/receive`, {method: 'POST', credentials: 'same-origin', signal: abort.signal, headers: {'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest'}, body: JSON.stringify({...pending, confirm_exclude_unmapped_products: confirmedExclusion})});
            const result = await response.json();
            if (response.ok && result.success === true && result.data?.success_insert_delivery === true) {
                const costOk = result.data.success_recalculate_costs === true, excluded = result.data.excluded_unmapped_products || [];
                showReceipt(excluded);
                show((costOk ? m.saved : m.saved_cost_warning) + (excluded.length ? ` ${m.excluded_notice} ${number(excluded.length)}.` : ''), costOk ? 'ok' : 'warn');
                check.textContent = m.back_to_deliveries;
                check.href = root + '/deliveries';
                check.hidden = false;
                pending = null;
                dirty = false;
                return;
            }
            const reason = result.reason || '', unmapped = result.errors?.unmapped_products;
            if (response.ok || response.status >= 500 || !response.status) { lockForCheck(m.unknown_result); return; }
            if (reason === 'DELIVERY_CATALOG_MAPPING_MISMATCH' && Array.isArray(unmapped) && unmapped.length && !confirmedExclusion) {
                lock(false);
                show('');
                title.textContent = m.exclude_title;
                issues.replaceChildren(...unmapped.map(line => {
                    const item = node('li', 'k-row');
                    item.append(node('b', 'k-grow', String(line.material_name || line.name || line.supplier_sku || m.product_col)));
                    return item;
                }));
                confirmText.textContent = m.exclude_hint;
                confirmSave.textContent = m.confirm_exclusion;
                confirmedExclusion = true;
                Kit.open(dialog);
                return;
            }
            if (['ORDER_ALREADY_DELIVERED', 'DELIVERY_ORDER_CLOSED'].includes(reason)) { uncertain = true; dirty = false; window.location.replace(`${root}/deliveries/${order.id}`); return; }
            if (reason === 'DELIVERY_SHIPMENT_UPDATED') { lockForCheck(m.shipment_updated); return; }
            if (reason.startsWith('KITCHEN_SHIFT_')) { shiftOver = true; show(m.shift_over, 'warn'); check.hidden = false; window.dispatchEvent(new CustomEvent('kitchen:worker-session-expired')); return; }
            lock(false);
            show(reason === 'INVALID_DELIVERY_DATE' ? m.invalid_date : reason === 'DELIVERY_NO_MAPPED_ITEMS' ? m.no_mapped_items : m.save_failed);
        } catch (error) {
            lockForCheck(m.unknown_result);
        } finally {
            clearTimeout(timer);
            if (!uncertain && !shiftOver) sessionStorage.removeItem(draftKey);
            busy = false;
            confirmSave.disabled = false;
        }
    }
    confirmSave.addEventListener('click', receive);
    // Quelqu'un s'est identifié : la saisie reprend où elle était, sans recharger.
    window.addEventListener('kitchen:worker-session-restored', () => {
        if (!shiftOver) return;
        shiftOver = false;
        lock(false);
        show('');
        check.hidden = true;
    });
    window.addEventListener('beforeunload', event => { if (busy || (dirty && !uncertain)) { event.preventDefault(); event.returnValue = ''; } });
})();
