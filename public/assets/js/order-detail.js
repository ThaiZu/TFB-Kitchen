/* Une commande : l'annuler. On ne quitte la page que si le serveur a vraiment annulé ; sinon elle reste et le dit. */
(function () {
    'use strict';
    const box = document.getElementById('od'), button = document.getElementById('odCancel');
    if (!box || !button) return;
    button.addEventListener('click', async () => {
        if (!confirm(button.dataset.ask)) return;
        const { id, list } = box.dataset;
        Kit.message('error', '', { into: '#odMessage' });
        button.disabled = true;
        let done = false, closed = false;
        try { const answer = await api(`/ajax/client-orders/${id}`, { method: 'DELETE' }); done = answer.ok && answer.success === true; closed = answer.closed === true; } catch { /* réseau coupé : même message */ }
        if (done) return location.replace(OrdersBack.to(id, list));
        // Retirée ou annulée entre-temps : la page rechargée le montre, sans ce bouton.
        if (closed) return location.reload();
        button.disabled = false;
        Kit.message('error', button.dataset.failed, { into: '#odMessage' }).scrollIntoView({ block: 'nearest' });
    });
})();
