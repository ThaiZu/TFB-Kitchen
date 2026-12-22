(() => {
    'use strict';
    const rows = [...document.querySelectorAll('.dl-line')];
    const picker = document.getElementById('dlPallet');
    const hint = document.getElementById('dlPalletHint');
    const tabs = document.querySelector('.dl-tabs');
    const overview = document.getElementById('kux-section-pallets');
    const t = picker ? JSON.parse(picker.closest('[data-pallet-text]')?.dataset.palletText || '{}') : {};
    const number = n => Number(n).toLocaleString(document.documentElement.lang || undefined, {maximumFractionDigits: 0});
    const scanError = document.getElementById('dlPalletError');
    let selected = 'all';
    let pallets = [];

    const palletOf = row => row.dataset.pallet || 'unassigned';
    const received = row => {
        const input = row.querySelector('input');
        return Number(input ? input.value : row.querySelector('.dl-received')?.textContent.replace(/\D/g, '') || 0);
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
        hint.textContent = selected === 'all'
            ? (t.whole || '')
            : `${t.shown.replace('{shown}', number(shown.length)).replace('{total}', number(total))}${t.whole ? ' ' + t.whole : ''}`;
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
            // Under each pallet: only the product categories it holds.
            if (id !== 'all') {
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
        const totals = document.createElement('div');
        totals.className = 'dl-ov-totals';
        const differing = all.filter(row => received(row) !== Number(row.dataset.ordered)).length;
        for (const [value, label] of [[pallets.filter(id => id !== 'unassigned').length, t.pallets], [all.length, t.products], [all.reduce((sum, row) => sum + Number(row.dataset.ordered), 0), t.ordered_packs], [differing, t.differing]]) {
            const tile = document.createElement('div');
            tile.append(cell('strong', number(value)), cell('span', label));
            totals.append(tile);
        }
        const cards = pallets.map(id => {
            const lines = all.filter(row => palletOf(row) === id);
            const card = document.createElement('section');
            card.className = 'dl-ov-pallet';
            card.setAttribute('aria-labelledby', `dlOv-${id}`);
            const head = document.createElement('header');
            const title = cell('h2', picker.querySelector(`[data-value="${CSS.escape(id)}"] strong`).textContent);
            title.id = `dlOv-${id}`;
            const open = cell('button', t.open, 'dl-button');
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
            for (const [category, items] of groups) {
                card.append(cell('h3', category, 'dl-group-title'));
                const table = document.createElement('table');
                const headRow = document.createElement('tr');
                headRow.append(cell('th', t.product_col), cell('th', t.ordered), cell('th', t.received), cell('th', t.difference));
                for (const th of headRow.children) th.scope = 'col';
                table.append(cell('caption', category, 'visually-hidden'));
                const thead = document.createElement('thead'); thead.append(headRow);
                const tbody = document.createElement('tbody');
                for (const row of items) {
                    const tr = document.createElement('tr');
                    const name = document.createElement('th');
                    name.scope = 'row';
                    name.append(cell('strong', row.querySelector('.dl-product strong').textContent), cell('small', row.querySelector('.dl-product small').textContent));
                    const got = received(row), diff = got - Number(row.dataset.ordered);
                    tr.append(name, cell('td', number(row.dataset.ordered)), cell('td', number(got)), cell('td', `${diff > 0 ? '+' : ''}${number(diff)}`, diff ? 'is-different' : 'is-equal'));
                    tbody.append(tr);
                }
                table.append(thead, tbody);
                card.append(table);
            }
            return card;
        });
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
    const dataNode=document.getElementById('dlData');
    if (!dataNode) return;
    const {root,order,messages:m}=JSON.parse(dataNode.textContent);
    const form=document.getElementById('dlForm'), fieldset=form.querySelector('fieldset'), save=document.getElementById('dlSave');
    if (!save) return;
    const notice=document.getElementById('dlNotice'), check=document.getElementById('dlCheck'), dialog=document.getElementById('dlConfirm'), issues=document.getElementById('dlIssues'), confirmText=document.getElementById('dlConfirmText'), confirmSave=document.getElementById('dlConfirmSave');
    const format=n=>Number(n).toLocaleString(undefined,{maximumFractionDigits:0});
    let pending=null, busy=false, confirmedExclusion=false, uncertain=false, dirty=false;
    const show=(text,success=false)=>{notice.hidden=false;notice.textContent=text;notice.classList.toggle('is-success',success);notice.scrollIntoView({block:'nearest'});};
    function summary(){let packs=0,different=0;rows.forEach(row=>{const qty=Number(row.querySelector('input').value),diff=qty-Number(row.dataset.ordered);packs+=Number.isFinite(qty)?qty:0;if(diff!==0)different++;const output=row.querySelector('output');output.textContent=`${diff>0?'+':''}${format(diff)}`;output.classList.toggle('is-different',diff!==0);});document.getElementById('dlSummary').textContent=`${format(packs)} ${m.packs} · ${different} ${m.differing_lines}`;return {packs,different};}
    rows.forEach(row=>{const input=row.querySelector('input');input.addEventListener('input',()=>{dirty=true;summary();});row.querySelectorAll('[data-step]').forEach(button=>button.addEventListener('click',()=>{input.value=String(Math.round(Math.max(0,Math.min(99999999,Number(input.value||0)+Number(button.dataset.step)))));input.dispatchEvent(new Event('input',{bubbles:true}));}));});
    summary();
    for(const id of ['dlDate','dlTime']) document.getElementById(id).addEventListener('input',()=>{dirty=true;});
    form.addEventListener('submit',event=>{event.preventDefault();if(busy||uncertain||!form.reportValidity())return;const quantities=Object.fromEntries(rows.map(row=>[row.dataset.key,row.querySelector('input').value]));pending={shipment_revision:order.shipment_revision,delivered_on:document.getElementById('dlDate').value+'T'+document.getElementById('dlTime').value,quantities};confirmedExclusion=false;issues.replaceChildren();const total=summary();confirmText.textContent=`${m.confirm_hint} ${format(total.packs)} ${m.packs}; ${total.different} ${m.differing_lines}.`;confirmSave.textContent=m.confirm_receipt;dialog.showModal();});
    document.getElementById('dlCancel').addEventListener('click',()=>dialog.close());
    function lockForCheck(text){uncertain=true;fieldset.disabled=true;check.hidden=false;show(text);}
    function showReceipt(excluded){
        const excludedIndexes=new Set(excluded.map(line=>line.line_index));
        rows.forEach((row,index)=>{
            // Lines may be grouped by category: match the API position, not the screen order.
            if(excludedIndexes.has(row.dataset.index===undefined?index:Number(row.dataset.index))){row.remove();return;}
            const input=row.querySelector('input'),label=row.querySelector('.dl-count .dl-quantity-label');
            const value=document.createElement('strong');value.className='dl-received';value.textContent=format(input.value);
            row.querySelector('.dl-stepper').replaceWith(value);
            const caption=document.createElement('span');caption.className=label.className;caption.textContent=m.received;label.replaceWith(caption);
        });
        if (excludedIndexes.size && picker) refreshPallets();
        const date=document.createElement('div');date.className='dl-date';
        const label=document.createElement('span');label.textContent=m.actual_delivery_date;
        const value=document.createElement('strong');const [day,time]=pending.delivered_on.split('T');value.textContent=day.split('-').reverse().join('.')+' '+time;
        date.append(label,value);document.getElementById('dlDateFields').replaceWith(date);
        const status=document.querySelector('.dl-status');status.className='dl-status dl-status--delivered';status.querySelector('i').className='bi bi-check2';status.querySelector('[data-status-text]').textContent=m.status_DELIVERED;
        document.querySelector('.dl-actions').remove();dialog.remove();
    }
    async function receive(){
        if(busy||!pending)return;busy=true;confirmSave.disabled=true;dialog.close();fieldset.disabled=true;show(m.saving);
        const abort=new AbortController(), timer=setTimeout(()=>abort.abort(),45000);
        try{
            const response=await fetch(`${root}/ajax/deliveries/${order.id}/receive`,{method:'POST',credentials:'same-origin',signal:abort.signal,headers:{'Content-Type':'application/json','X-Requested-With':'XMLHttpRequest'},body:JSON.stringify({...pending,confirm_exclude_unmapped_products:confirmedExclusion})});
            const result=await response.json();
            if(response.ok&&result.success===true&&result.data?.success_insert_delivery===true){
                const costOk=result.data.success_recalculate_costs===true, excluded=result.data.excluded_unmapped_products||[];
                showReceipt(excluded);show((costOk?m.saved:m.saved_cost_warning)+(excluded.length?` ${m.excluded_notice} ${excluded.length}.`:''),costOk);check.textContent=m.back_to_deliveries;check.href=root+'/deliveries';check.hidden=false;pending=null;dirty=false;return;
            }
            const reason=result.reason||'', unmapped=result.errors?.unmapped_products;
            if(response.ok||response.status>=500||!response.status){lockForCheck(m.unknown_result);return;}
            if(reason==='DELIVERY_CATALOG_MAPPING_MISMATCH'&&Array.isArray(unmapped)&&unmapped.length&&!confirmedExclusion){
                fieldset.disabled=false;issues.replaceChildren();unmapped.forEach(line=>{const li=document.createElement('li');li.textContent=String(line.material_name||line.name||line.supplier_sku||m.unmapped_line);issues.append(li);});confirmText.textContent=m.exclude_hint;confirmSave.textContent=m.confirm_exclusion;confirmedExclusion=true;dialog.showModal();return;
            }
            if(['ORDER_ALREADY_DELIVERED','DELIVERY_ORDER_CLOSED'].includes(reason)){uncertain=true;dirty=false;window.location.replace(`${root}/deliveries/${order.id}`);return;}
            if(reason==='DELIVERY_SHIPMENT_UPDATED'){lockForCheck(m.shipment_updated);return;}
            if(reason.startsWith('KITCHEN_SHIFT_')){fieldset.disabled=true;show(m.shift_required);check.hidden=false;window.dispatchEvent(new CustomEvent('kitchen:worker-session-expired'));return;}
            if(reason==='INVALID_MATERIAL_PACKAGE_UNIT_OR_SIZE'){
                // A catalogue package problem, not a quantity one. Name the products once the API lists them.
                const items=Array.isArray(result.errors?.invalid_packages)?result.errors.invalid_packages:[];
                const names=[...new Set(items.map(item=>String(item?.material_name||item?.name||item?.supplier_sku||'').trim()).filter(Boolean))];
                fieldset.disabled=false;show(m.invalid_package+(names.length?` ${m.invalid_package_products} ${names.join(', ')}.`:''));return;
            }
            // Show the API refusal code with the generic message, so an unexpected refusal can be traced.
            const code=/^[A-Z0-9_]{1,64}$/.test(reason)?` (${reason})`:` (HTTP ${response.status})`;
            fieldset.disabled=false;show(reason==='INVALID_DELIVERY_DATE'?m.invalid_date:reason==='DELIVERY_NO_MAPPED_ITEMS'?m.no_mapped_items:m.save_failed+code);
        }catch(error){lockForCheck(m.unknown_result);}
        finally{clearTimeout(timer);busy=false;confirmSave.disabled=false;}
    }
    confirmSave.addEventListener('click',receive);
    window.addEventListener('beforeunload',event=>{if(busy||(dirty&&!uncertain)){event.preventDefault();event.returnValue='';}});
})();
