(() => {
    'use strict';
    // Sticky bars at the bottom (delivery receipt, labels, …) sit just above
    // the tab bar, whose height changes with the language and the width.
    const tabbar = document.querySelector('.app-tabbar-bar');
    if (tabbar && 'ResizeObserver' in window) {
        const setTabbar = () => { if (getComputedStyle(tabbar).position === 'fixed') document.documentElement.style.setProperty('--app-tabbar-h', tabbar.offsetHeight + 'px'); };
        new ResizeObserver(setTabbar).observe(tabbar);
    }
    const locale = document.documentElement.lang || undefined;
    const dateFormatter = new Intl.DateTimeFormat(locale, {dateStyle:'long', timeZone:'UTC'});
    for (const date of document.querySelectorAll('time[data-kux-date]')) {
        const parsed = new Date(date.dateTime.slice(0, 10) + 'T12:00:00Z');
        if (!Number.isNaN(parsed.getTime())) date.textContent = dateFormatter.format(parsed);
    }
    // Day and month; the year only when it is not the current one.
    for (const date of document.querySelectorAll('time[data-kux-day]')) {
        const parsed = new Date(date.dateTime.slice(0, 10) + 'T12:00:00Z');
        if (Number.isNaN(parsed.getTime())) continue;
        date.textContent = new Intl.DateTimeFormat(locale, {day:'numeric', month:'long', timeZone:'UTC',
            ...(parsed.getUTCFullYear() === new Date().getFullYear() ? {} : {year:'numeric'})}).format(parsed);
    }
    // A toggle bar (data-kux-tabs) shows one page per choice: only the
    // selected panel is on screen, the others stay hidden until chosen.
    for (const nav of document.querySelectorAll('.kux-section-nav[data-kux-tabs]')) {
        const pairs=[...nav.querySelectorAll('a[href^="#kux-section-"]')].map(link=>[link,document.getElementById(link.hash.slice(1))]).filter(([,panel])=>panel);
        if (pairs.length<2) continue;
        nav.setAttribute('role','tablist');
        for (const [link,panel] of pairs) {
            link.setAttribute('role','tab');link.setAttribute('aria-controls',panel.id);
            if(!link.id)link.id=panel.id+'-tab';
            panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',link.id);
        }
        const show=(link,moveFocus)=>{
            let current=null;
            for (const [item,panel] of pairs) {
                const selected=item===link;
                item.setAttribute('aria-selected',String(selected));
                item.setAttribute('aria-current',selected?'location':'false');
                item.tabIndex=selected?0:-1;
                panel.hidden=!selected;
                if(selected)current=panel;
            }
            if(!moveFocus)return;
            history.replaceState(null,'',link.hash);
            // Start the new page right under the bar when the page was scrolled.
            const below=nav.getBoundingClientRect().bottom+8,top=current.getBoundingClientRect().top;
            if(top<below)scrollBy({top:top-below});
            link.focus({preventScroll:true});
        };
        show((pairs.find(([link])=>link.hash===location.hash)||pairs[0])[0],false);
        nav.addEventListener('click',event=>{
            const link=event.target.closest('a[role="tab"]');
            if(!link||event.ctrlKey||event.metaKey||event.shiftKey)return;
            event.preventDefault();show(link,true);
        });
        nav.addEventListener('keydown',event=>{
            if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
            const links=pairs.map(([link])=>link),index=links.indexOf(document.activeElement);
            if(index<0)return;
            event.preventDefault();
            const next=event.key==='Home'?0:event.key==='End'?links.length-1:(index+(event.key==='ArrowRight'?1:-1)+links.length)%links.length;
            show(links[next],true);
        });
    }
    for (const nav of document.querySelectorAll('.kux-section-nav:not([data-kux-tabs])')) {
        nav.addEventListener('click', event => {
            const link = event.target.closest('a[href^="#kux-section-"]');
            if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
            const target = document.getElementById(link.hash.slice(1));
            if (!target) return;
            event.preventDefault();
            for (const item of nav.querySelectorAll('a')) item.setAttribute('aria-current', item === link ? 'location' : 'false');
            history.replaceState(null, '', link.hash);
            target.focus({preventScroll:true});
            target.scrollIntoView({block:'start'});
        });
    }
    const sectionBars=[...document.querySelectorAll('.kux-section-nav:not([data-kux-tabs])')].map(nav=>
        [...nav.querySelectorAll('a[href^="#kux-section-"]')].map(link=>[link,document.getElementById(link.hash.slice(1))]).filter(([,target])=>target)
    ).filter(bar=>bar.length>1);
    let frame=0;
    function updateSections() {
        frame=0;
        const top=(document.querySelector('.app-topbar')?.getBoundingClientRect().height||0)+110;
        for(const bar of sectionBars){
            const visible=bar.filter(([,target])=>target.getClientRects().length);
            const current=visible.filter(([,target])=>target.getBoundingClientRect().top<=top).at(-1)||visible[0];
            for(const pair of bar)pair[0].setAttribute('aria-current',pair===current?'location':'false');
        }
    }
    if(sectionBars.length){
        addEventListener('scroll',()=>{if(!frame)frame=requestAnimationFrame(updateSections);},{passive:true});
        updateSections();
    }
    // Recipe quantities: the server gives each one for the recipe's yield, a sub-recipe's elements already brought to what the product
    // needs (detail.twig). « Nombre de pièces » multiplies them all; grams are shown whole, small amounts with up to 3 decimals.
    const amount = document.getElementById('ficheRecipePieces');
    const quantities = [...document.querySelectorAll('[data-kux-ingredient]')];
    const showQuantities = factor => {
        for (const element of quantities) {
            if (element.dataset.kuxIngredient==='') continue;
            const value=Number(element.dataset.kuxIngredient)*factor;
            element.textContent = Number.isFinite(value)
                ? new Intl.NumberFormat(locale,{maximumFractionDigits:value>=100?0:value>=10?1:3}).format(value) : '–';
        }
    };
    if (amount) {
        const original = Number(amount.dataset.originalYield);
        // « 7 pièces », « 1 pièce » : the cards and the ticket repeat the count, in the singular for one.
        const counts = [...document.querySelectorAll('[data-kux-pieces-text]')];
        const hint = document.getElementById('ficheRecipePiecesHint'), yieldNote = document.getElementById('ficheRecipeYield');
        const usual = Number(amount.defaultValue);
        const scale = () => {
            const requested = amount.valueAsNumber;
            const valid = recipePiecesValid(amount);
            amount.setAttribute('aria-invalid', String(!valid));
            hint.hidden = valid;
            yieldNote.hidden = !valid || requested === usual;
            showQuantities(valid ? requested/original : NaN);
            const count = valid ? new Intl.NumberFormat(locale).format(requested) : '–';
            const label = requested === 1 ? amount.dataset.kuxPieceOne : amount.dataset.kuxPieceMany;
            for (const element of counts) element.textContent = valid ? label.replace('%d', count) : '–';
        };
        amount.addEventListener('input', scale);
        // − and + change the count by one piece, never below 1.
        const steps=[...document.querySelectorAll('[data-kux-step]')];
        const syncSteps=()=>{for(const button of steps)button.disabled=Number(button.dataset.kuxStep)<0&&Number(amount.value)<=Number(amount.min||1);};
        for(const button of steps)button.addEventListener('click',()=>{
            const current=Math.round(Number(amount.value))||Number(amount.min||1);
            amount.value=String(Math.min(Number(amount.max||1000000),Math.max(Number(amount.min||1),current+Number(button.dataset.kuxStep))));
            amount.dispatchEvent(new Event('input',{bubbles:true}));
        });
        amount.addEventListener('input',syncSteps);syncSteps();
        // The field shows whole pieces (a fractional yield is rounded): the quantities follow it from the start.
        scale();
    } else showQuantities(1);
    const clock = new Intl.DateTimeFormat(locale,{hour:'2-digit',minute:'2-digit'});
    for (const time of document.querySelectorAll('time[data-kux-time]')) {
        const value = new Date(time.dateTime);
        if (!Number.isNaN(value.getTime())) time.textContent=clock.format(value);
    }
})();
