(() => {
    'use strict';
    const byId = id => document.getElementById(id);
    const {root, id, messages: m} = JSON.parse(byId('dlData').textContent);
    const manifest = byId('dlManifest');
    const notice = byId('dlNotice');
    const panels = () => [...manifest.querySelectorAll('.dl-pallet-panel')];
    const current = () => panels().find(panel => !panel.hidden);
    const panelFor = value => panels().find(panel => panel.dataset.id === value);
    const panelTitle = panel => panel.querySelector('h2').textContent;
    let busy = false, locked = false;

    function select(value) {
        const panel = panelFor(value);
        if (!panel) return;
        for (const other of panels()) other.hidden = other !== panel;
        for (const button of manifest.querySelectorAll('[data-value]')) {
            const active = button.dataset.value === value;
            button.setAttribute('aria-pressed', String(active));
            if (active) button.scrollIntoView({block: 'nearest', inline: 'nearest'});
        }
        if (byId('dlPalletError')) byId('dlPalletError').hidden = true;
        if (!byId('dlSave')) return;
        const editable = panel.hasAttribute('data-editable');
        byId('dlNote').value = panel.dataset.note || '';
        byId('dlNoteField').hidden = !editable;
        manifest.querySelector('.dl-actions').hidden = !editable;
        byId('dlSave').hidden = panel.dataset.status !== 'PENDING';
        byId('dlFound').hidden = panel.dataset.status !== 'MISSING';
        const all = manifest.querySelector('[data-action="all"]');
        if (all) all.hidden = byId('dlSave').hidden;
    }

    window.setupDeliveryScanner(panelFor, select, {unknown: m.unknown_pallet, camera_error: m.pallet_camera_error});
    if (current()) select(current().dataset.id);
    manifest.addEventListener('click', event => {
        const button = event.target.closest('button');
        if (!button || busy || locked) return;
        const panel = current();
        if (button.dataset.value) return select(button.dataset.value);
        if (button.dataset.action) return start(button.dataset.action);
        if (button.dataset.step) {
            const input = button.parentElement.querySelector('input');
            input.value = Math.max(0, Math.min(Number(input.max), Math.round(Number(input.value) + Number(button.dataset.step))));
            input.dispatchEvent(new Event('input', {bubbles: true}));
        }
        if (button.hasAttribute('data-add')) {
            const extras = panel.querySelector('.dl-extras');
            extras.append(byId('dlExtra').content.cloneNode(true));
            extras.lastElementChild.querySelector('input').focus();
            panel.dataset.dirty = '1';
        }
        if (button.hasAttribute('data-remove')) {
            button.closest('.dl-extra').remove();
            panel.dataset.dirty = '1';
        }
    });
    manifest.addEventListener('submit', event => event.preventDefault());
    manifest.addEventListener('input', event => {
        if (event.target.id === 'dlNote') {
            current().dataset.note = event.target.value;
            current().dataset.dirty = '1';
            return;
        }
        const panel = event.target.closest('.dl-pallet-panel');
        if (panel) panel.dataset.dirty = '1';
        if (!event.target.closest('.dl-stepper')) return;
        const row = event.target.closest('.dl-line');
        const quantity = Number(event.target.value);
        row.querySelector('.dl-damage input').max = String(quantity);
        const difference = quantity - Number(row.dataset.ordered);
        const output = row.querySelector('output');
        output.textContent = (difference > 0 ? '+' : '') + difference.toLocaleString(document.documentElement.lang);
        output.classList.toggle('is-different', difference !== 0);
    });

    const dialog = byId('dlConfirm');
    if (!dialog) return;
    const issues = byId('dlIssues');
    const confirm = byId('dlConfirmSave');
    const without = byId('dlWithout');
    byId('dlCancel').onclick = () => dialog.close();
    window.addEventListener('beforeunload', event => {
        if (busy || (!locked && (manifest.querySelector('[data-dirty]') || byId('dlNote')?.value))) {
            event.preventDefault();
            event.returnValue = '';
        }
    });

    function prompt(title, text, action, callback, choices = []) {
        byId('dlConfirmTitle').textContent = title;
        byId('dlConfirmText').textContent = text;
        issues.replaceChildren();
        const choicesWithClaims = choices.filter(item => item.claim);
        const update = () => { confirm.disabled = !choicesWithClaims.some(item => item.checkbox.checked); };
        for (const choice of choices) {
            const li = document.createElement('li');
            if (choice.claim) {
                const label = document.createElement('label');
                const box = document.createElement('input');
                box.type = 'checkbox';
                box.addEventListener('change', update);
                choice.checkbox = box;
                label.append(box, choice.text);
                li.append(label);
            } else {
                li.textContent = choice.text;
            }
            issues.append(li);
        }
        confirm.textContent = action;
        confirm.disabled = choicesWithClaims.length > 0;
        without.hidden = !choicesWithClaims.length;
        without.onclick = () => { dialog.close(); callback(); };
        confirm.onclick = () => {
            for (const choice of choicesWithClaims) if (choice.checkbox.checked) choice.claim();
            dialog.close();
            callback();
        };
        dialog.showModal();
    }

    function start(action) {
        const panel = current();
        if (!panel?.hasAttribute('data-editable')) return;
        const all = action === 'all';
        const selected = all ? panels().filter(p => p.dataset.status === 'PENDING') : [panel];
        const payload = {
            shipment_revision: Number(manifest.dataset.revision),
            action: all ? 'receive' : action, pallet_id: all ? 'all' : panel.dataset.id,
            claims: [], note: all ? '' : byId('dlNote').value.trim()
        };
        const send = () => save(payload, selected);
        if (action === 'missing') {
            payload.confirm_missing = true;
            return prompt(panelTitle(panel), m.missing_hint, m.missing_claim, send);
        }
        if (all) {
            payload.pallet_notes = Object.fromEntries(selected.filter(p => p.dataset.note?.trim())
                .map(p => [p.dataset.id, p.dataset.note.trim()]));
        }
        payload.quantities = Object.create(null);
        payload.damaged = Object.create(null);
        payload.extras = [];
        const differences = [];
        for (const item of selected) {
            const invalid = item.querySelector('input:invalid');
            if (invalid) {
                select(item.dataset.id);
                invalid.reportValidity();
                return;
            }
            for (const row of item.querySelectorAll('.dl-line')) {
                const key = row.dataset.key;
                const actual = Number(row.querySelector('.dl-stepper input').value);
                const damaged = Number(row.querySelector('.dl-damage input').value);
                const expected = Number(row.dataset.ordered);
                payload.quantities[key] = actual;
                payload.damaged[key] = damaged;
                if (actual === expected && !damaged) continue;
                const name = row.querySelector('.dl-product strong').textContent;
                const damage = damaged ? ' · ' + m.damaged + ' ' + damaged : '';
                differences.push({
                    text: panelTitle(item) + ' · ' + name + ' · ' + expected + ' → ' + actual + damage,
                    claim: () => payload.claims.push(key)
                });
            }
            for (const row of item.querySelectorAll('.dl-extra')) {
                const [name, quantity] = row.querySelectorAll('input');
                const extra = {pallet_id: item.dataset.id, name: name.value.trim(), quantity: Number(quantity.value), claim: false};
                payload.extras.push(extra);
                differences.push({
                    text: panelTitle(item) + ' · ' + extra.name + ' × ' + extra.quantity + ' · ' + m.no_stock,
                    claim: () => { extra.claim = true; }
                });
            }
        }
        if (!differences.length) return send();
        prompt(m.claim_title, m.claim_hint, m.with_claims, send, differences);
    }

    function show(text, success = false) {
        notice.hidden = false;
        notice.textContent = text;
        notice.classList.toggle('is-ok', success);
        notice.classList.toggle('is-warn', !success);
        notice.scrollIntoView({block: 'nearest'});
    }

    function lock(message) {
        locked = true;
        byId('dlCheck').hidden = false;
        show(message);
    }

    // Re-read server-owned receipt status, actor, date and access after each write.
    // Carry only unsent drafts for the same shipment revision and unchanged pallets.
    async function refresh(selected, signal) {
        const response = await fetch(root + '/deliveries/' + id, {cache: 'no-store', signal});
        if (!response.ok) return false;
        const documentCopy = new DOMParser().parseFromString(await response.text(), 'text/html');
        const updated = documentCopy.getElementById('dlManifest');
        if (!updated || updated.dataset.shipment !== manifest.dataset.shipment) return false;
        for (const panel of panels()) {
            const fresh = updated.querySelector('[data-id="' + CSS.escape(panel.dataset.id) + '"]');
            if (selected.includes(panel)) {
                if (!fresh || fresh.dataset.status === panel.dataset.status) return false;
            } else if (panel.dataset.dirty && updated.dataset.revision === manifest.dataset.revision &&
                       fresh?.hasAttribute('data-editable') && fresh.dataset.status === panel.dataset.status) {
                fresh.replaceWith(panel);
            }
        }
        manifest.dataset.revision = updated.dataset.revision;
        manifest.replaceChildren(...updated.childNodes);
        const next = panels().find(p => p.dataset.status === 'PENDING') || panelFor(selected[0].dataset.id);
        select(next.dataset.id);
        return true;
    }

    async function save(payload, selected) {
        if (busy || locked) return;
        busy = true;
        manifest.querySelector('fieldset').disabled = true;
        show(m.saving);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 45000);
        let saved = false;
        try {
            const response = await fetch(root + '/ajax/deliveries/' + id + '/receive', {
                method: 'POST', credentials: 'same-origin', signal: controller.signal,
                headers: {'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest'},
                body: JSON.stringify(payload)
            });
            const result = await response.json();
            if (response.ok && result.success === true && result.data?.success_insert_delivery === true) {
                saved = true;
                const ok = result.data.success_recalculate_costs !== false;
                const message = ok ? m.receipt_saved : m.saved_cost_warning;
                const excluded = result.data.excluded_unmapped_products?.length || 0;
                if (!await refresh(selected, controller.signal)) return lock(message + ' ' + m.check_status);
                show(message + (excluded ? ' ' + m.excluded_notice + ' ' + excluded : ''), ok && !excluded);
                return;
            }
            if (response.ok || response.status >= 500) return lock(m.unknown_result);
            if (response.status === 409) return lock(m.shipment_updated);
            if (result.reason?.startsWith('KITCHEN_SHIFT_')) {
                window.dispatchEvent(new CustomEvent('kitchen:worker-session-expired'));
                return lock(m.shift_required);
            }
            const unmapped = result.errors?.unmapped_products;
            if (result.reason === 'DELIVERY_CATALOG_MAPPING_MISMATCH' && unmapped?.length && !payload.confirm_exclude_unmapped_products) {
                notice.hidden = true;
                const items = unmapped.map(line => ({text: line.material_name || line.name || line.supplier_sku || m.unmapped_line}));
                return prompt(m.exclude_title, m.exclude_hint, m.confirm_exclusion,
                    () => save({...payload, confirm_exclude_unmapped_products: true}, selected), items);
            }
            show(m.save_failed);
        } catch {
            lock(saved ? m.receipt_saved + ' ' + m.check_status : m.unknown_result);
        } finally {
            clearTimeout(timer);
            busy = false;
            manifest.querySelector('fieldset').disabled = locked;
        }
    }
})();
