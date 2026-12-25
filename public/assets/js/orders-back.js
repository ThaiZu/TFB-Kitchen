/* Revenir à la liste des commandes telle qu'on l'a quittée : dates, filtres, vue et endroit de la page.
   La liste note d'où l'on part ; le retour de la commande y ramène. Arrivé d'ailleurs (accueil, lien gardé),
   le retour garde l'adresse écrite par le serveur : le jour du retrait. */
(function () {
    'use strict';
    const KEY = 'kitchen_orders_back';
    const read = () => { try { return JSON.parse(sessionStorage.getItem(KEY)); } catch { return null; } };
    const write = v => { try { sessionStorage.setItem(KEY, JSON.stringify(v)); } catch { /* sans mémoire, l'adresse du serveur suffit */ } };

    window.OrdersBack = {
        /* La commande qu'on vient de créer revient au même endroit que le bouton qui l'a commencée. */
        created(id) { const v = read(); if (v?.id === 'new') write({ ...v, id: String(id) }); },
        /* À appeler par la liste une fois dessinée. */
        restore() {
            const v = read(), again = performance.getEntriesByType('navigation')[0]?.type === 'back_forward';
            if (!v || v.url !== location.href || !(v.back || again)) return;
            write({ ...v, back: false });
            scrollTo({ top: v.y, behavior: 'instant' });
        },
        /* L'adresse du retour, et la marque qui rendra la liste à sa place. */
        to(id, fallback) {
            const v = read();
            if (v?.id !== String(id)) return fallback;
            write({ ...v, back: true });
            return v.url;
        },
    };

    if (document.getElementById('or')) document.addEventListener('click', e => {
        const id = /\/orders\/(new|\d+)$/.exec(e.target.closest?.('a[href]')?.pathname ?? '')?.[1];
        if (id) write({ url: location.href, y: scrollY, id });
    });
    document.addEventListener('click', e => {
        const a = e.target.closest?.('a[data-orders-back]');
        if (a) a.href = window.OrdersBack.to(a.dataset.ordersBack, a.href);
    });
})();
