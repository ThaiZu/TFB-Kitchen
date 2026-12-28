/* Réclamations : deux pages (en attente, clôturées), le choix d'un fournisseur, le tiroir d'une réclamation. */
(() => {
  const { fileUrl, fileFailed } = document.currentScript.dataset;
  const drawer = document.getElementById('clDrawer');
  // « Envoyée, mais pas les photos » se dit une fois : recharger la page ne le répète pas.
  if (new URLSearchParams(location.search).has('photos')) history.replaceState(history.state, '', location.pathname);
  if (!drawer) return; // la liste n'a pas pu être lue
  const tabs = [...document.querySelectorAll('.cl-bar [role=tab]')], supplier = document.getElementById('clSupplier');
  const paneOf = tab => document.getElementById(tab.getAttribute('aria-controls'));

  function show(tab, focus = false) {
    for (const other of tabs) {
      const on = other === tab;
      other.setAttribute('aria-selected', String(on)); other.tabIndex = on ? 0 : -1; paneOf(other).hidden = !on;
    }
    if (focus) tab.focus();
  }
  tabs.forEach((tab, at) => {
    tab.addEventListener('click', () => show(tab));
    tab.addEventListener('keydown', event => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); show(tabs[(at + 1) % tabs.length], true); }
    });
  });

  /* Le fournisseur vaut pour les deux pages : les nombres des onglets suivent. */
  function filter() {
    for (const tab of tabs) {
      let seen = 0;
      for (const card of paneOf(tab).querySelectorAll('.kux-claim')) {
        card.hidden = !!supplier?.value && card.dataset.supplier !== supplier.value;
        if (!card.hidden) seen++;
      }
      tab.querySelector('[data-cl-count]').textContent = seen;
      paneOf(tab).querySelector('[data-cl-empty]').hidden = seen > 0;
    }
  }
  supplier?.addEventListener('change', filter);
  filter(); // le navigateur peut avoir gardé le choix en revenant sur la page

  document.addEventListener('click', event => {
    const card = event.target.closest('.kux-claim'), file = event.target.closest('#clDrawer [data-file]');
    if (card) {
      document.getElementById('clDrawerTitle').textContent = card.querySelector('strong').textContent;
      const body = drawer.querySelector('.k-drawer-b');
      body.replaceChildren(document.getElementById('clClaim-' + card.dataset.claim).content.cloneNode(true));
      Kit.open(drawer); body.scrollTop = 0;
    } else if (file) openFile(file);
  });

  async function openFile(button) {
    if (button.disabled) return;
    button.disabled = true; Kit.message('error', '', { into: '#clFileMessage' });
    try {
      const response = await fetch(fileUrl + encodeURIComponent(button.dataset.file) + '/presigned-url');
      const result = await response.json();
      if (!result.ok || !/^https?:\/\//i.test(result.url || '')) throw new Error('no url');
      const link = document.createElement('a');
      link.href = result.url; link.target = '_blank'; link.rel = 'noopener'; link.click();
    } catch {
      Kit.message('error', fileFailed, { into: '#clFileMessage' });
    } finally { button.disabled = false; }
  }
})();
