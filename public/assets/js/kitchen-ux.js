(() => {
    'use strict';
    const locale = document.documentElement.lang || undefined;
    const dateFormatter = new Intl.DateTimeFormat(locale, {dateStyle:'long', timeZone:'UTC'});
    for (const date of document.querySelectorAll('time[data-kux-date]')) {
        const parsed = new Date(date.dateTime.slice(0, 10) + 'T12:00:00Z');
        if (!Number.isNaN(parsed.getTime())) date.textContent = dateFormatter.format(parsed);
    }
    for (const nav of document.querySelectorAll('.kux-section-nav')) {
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
    const sectionBars=[...document.querySelectorAll('.kux-section-nav')].map(nav=>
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
    const amount = document.getElementById('ficheRecipePieces');
    if (amount) {
        const original = Number(amount.dataset.originalYield);
        const quantities = [...document.querySelectorAll('[data-kux-ingredient]')];
        const quantityFormatter = new Intl.NumberFormat(locale, {maximumFractionDigits:4});
        amount.addEventListener('input', () => {
            const requested = Number(amount.value);
            if (!amount.validity.valid || requested<=0 || original<=0) return;
            for (const element of quantities) {
                if (element.dataset.kuxIngredient==='') continue;
                const value=Number(element.dataset.kuxIngredient);
                if (Number.isFinite(value)) element.textContent=quantityFormatter.format(value*requested/original);
            }
        });
    }
    const clock = new Intl.DateTimeFormat(locale,{hour:'2-digit',minute:'2-digit'});
    for (const time of document.querySelectorAll('time[data-kux-time]')) {
        const value = new Date(time.dateTime);
        if (!Number.isNaN(value.getTime())) time.textContent=clock.format(value);
    }
})();
