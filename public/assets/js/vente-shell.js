/* Choix du module et bouton FR / NL. Chargé seulement là où le module Vente existe. */
(() => {
    const own = document.currentScript, ROOT = own.dataset.root, codes = JSON.parse(own.dataset.codes);
    const wrap = document.getElementById('ventePick'), pop = document.getElementById('ventePop'), button = document.getElementById('ventePickButton');
    const send = async (path, body) => {
        try {
            const r = await fetch(ROOT + path, {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest'}, body: JSON.stringify(body)});
            const d = await r.json();
            return r.ok && d.success ? d : null;
        } catch (_) { return null; }
    };
    const fail = () => window.showSnack?.(false, wrap?.dataset.error || '');

    if (wrap && pop && button) {
        const open = on => {
            pop.hidden = !on;
            button.setAttribute('aria-expanded', String(on));
            if (on) (pop.querySelector('[aria-checked="true"]') || pop.querySelector('button')).focus({preventScroll: true});
        };
        button.addEventListener('click', () => open(pop.hidden));
        document.addEventListener('click', e => { if (!pop.hidden && !wrap.contains(e.target)) open(false); });
        wrap.addEventListener('keydown', e => {
            if (pop.hidden) return;
            const items = [...pop.querySelectorAll('button,a')], i = items.indexOf(document.activeElement);
            // Échap ferme la liste, pas tout le menu.
            if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); open(false); button.focus(); }
            else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus(); }
        });
        pop.addEventListener('click', async e => {
            const pick = e.target.closest('[data-vente-module]');
            if (!pick) return;
            pop.querySelectorAll('button').forEach(b => b.disabled = true);
            const done = await send('/ajax/module', {module: pick.dataset.venteModule});
            if (done) return location.assign(ROOT + done.home);
            pop.querySelectorAll('button').forEach(b => b.disabled = false);
            fail();
        });
    }

    // Une commande ou un formulaire commencé ailleurs que dans Vente n'est pas gardé : on demande avant.
    let dirty = false;
    const touched = e => {
        const el = e.target;
        if (!e.isTrusted || document.getElementById('vente') || el.closest('.app-topbar,.app-nav-sheet,.app-tabbar-bar,.modal#tabletWorkerModal,#productionSectorModal')) return;
        if (e.type === 'input' ? !el.closest('form[method="GET" i],form[method="get" i]') : /\/orders\/(new|\d+)/.test(location.pathname) && el.closest('button')) dirty = true;
    };
    document.addEventListener('input', touched, true);
    document.addEventListener('click', touched, true);
    document.addEventListener('click', async e => {
        const b = e.target.closest('[data-vente-lang]');
        if (!b || b.getAttribute('aria-pressed') === 'true') return;
        const leave = new Event('beforeunload', {cancelable: true});
        if (!window.dispatchEvent(leave) || leave.defaultPrevented) return window.showSnack?.(false, codes.lang_busy);
        if (dirty && !confirm(codes.lang_lose)) return;
        b.disabled = true;
        if (await send('/ajax/language', {lang: b.dataset.venteLang})) { location.reload(); setTimeout(() => { b.disabled = false; }, 4000); return; }
        b.disabled = false;
        fail();
    });

    // La page hors ligne garde le français et le néerlandais, sans changer celle de la production.
    const offline = () => window.caches?.keys().then(async names => {
        for (const n of names.filter(x => x.startsWith('kitchen-shell-'))) {
            const page = await fetch(ROOT + '/offline-vente.html');
            if (page.ok) await (await caches.open(n)).put(new URL(ROOT + '/offline.html', location.origin), page);
        }
    }).catch(() => { /* la page d'origine reste */ });
    offline();
    navigator.serviceWorker?.ready.then(offline);
    navigator.serviceWorker?.addEventListener('controllerchange', offline);

    // Le serveur répond avec un code (« invalid_pin ») : on affiche une phrase.
    for (const box of document.querySelectorAll('#tabletWorkerError,#dashboardShiftEntryModal [role="alert"],#dashboardShiftEntryModal .alert')) {
        new MutationObserver(() => { const said = box.textContent.trim(), t = codes[said] || (/^(Failed to fetch|Load failed|NetworkError|Unexpected token|Unexpected end|JSON\.parse|The string did not match)/.test(said) && codes.network); if (t) box.textContent = t; }).observe(box, {childList: true, characterData: true, subtree: true});
    }
})();
