// Inventaire des matières premières (/material-stocktaking): scanner count, and a manual count
// with a search field and a « Filtres » drawer (count status, category), all filtered on the client.
(() => {
  'use strict';
  const data = JSON.parse(document.getElementById('msData').textContent);
  const root = data.root, messages = data.messages, screen = data.screen;
  const $ = id => document.getElementById(id);
  const tabs = [...document.querySelectorAll('.ms-tab')], scanner = $('msScanner'), manual = $('msManual');
  const code = $('msCode'), scannedList = $('msScanned'), scannedRows = $('msScannedRows'), zero = $('msZero'), scannerActions = $('msScannerActions'), saveScanner = $('msSaveScanner');
  const manualLines = $('msManualLines'), manualProgress = $('msManualProgress'), nextManual = $('msNextManual'), saveManual = $('msSaveManual'), actions = $('msManualActions');
  const search = $('msSearch'), filterBar = $('msFilterBar'), filterOpen = $('msFilterOpen'), filterLabel = $('msFilterLabel'), filterResult = $('msFilterResult'), filterSummary = $('msFilterSummary'), filterClear = $('msFilterClear');
  const drawer = $('msFilterDrawer'), drawerBody = $('msFilterBody'), statusTiles = $('msStatusTiles'), categoryTiles = $('msCategoryTiles'), filterApply = $('msFilterApply'), filterReset = $('msFilterReset');
  const lang = document.documentElement.lang || undefined;
  const collator = new Intl.Collator(lang, { sensitivity: 'base', numeric: true }), plural = new Intl.PluralRules(lang);
  const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  const quantityForInput = value => { const number = Number(value); return Number.isFinite(number) && number >= 0 ? String(number) : '0'; };
  const format = (value, signed = false) => Kit.number(value, { decimals: 4, signed });
  const phrase = (name, n) => messages[name + (n === 1 ? '_one' : '_many')].replace('{n}', format(n));
  const node = (tag, className = '', text = '') => { const made = document.createElement(tag); if (className) made.className = className; made.textContent = text; return made; };
  const show = (text, kind = 'error', action = null) => { Kit.message(kind, text, { into: '#msNotice', action }); if (text) $('msNotice').scrollIntoView({ block: 'nearest' }); };
  const request = async (path, payload) => {
    const response = await fetch(root + path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' }, body: JSON.stringify(payload) });
    const result = await response.json();
    if (!response.ok || result.success !== true) { if (result.reason === 'shift_required') window.dispatchEvent(new CustomEvent('kitchen:worker-session-expired')); throw { ...result, status: response.status }; }
    return result;
  };

  // ── Scanner ───────────────────────────────────────────────────────────
  // One row per material: the digits of the codes are never shown. `item` is what the API answered for a code; null until then.
  let scanRevision = 0, scanned = [];
  const scannedMaterials = () => {
    const groups = new Map();
    for (const { item } of scanned) if (item) {
      const group = groups.get(item.id_material) || { id: item.id_material, name: item.name, unit: item.unit_name, packs: 0, quantity: 0 };
      group.packs += 1; group.quantity += Number(item.package_size_in_base_unit);
      groups.set(item.id_material, group);
    }
    return [...groups.values()];
  };
  const uncountedByScan = () => { const ids = new Set(scannedMaterials().map(group => String(group.id))); return screen.lines.filter(line => !ids.has(String(line.id_material))); };
  function renderScanned() {
    const groups = scannedMaterials(), left = uncountedByScan();
    scannedRows.replaceChildren(...groups.map(group => {
      const row = node('div', 'k-row ms-scanned'), remove = node('button');
      remove.type = 'button'; remove.setAttribute('aria-label', messages.remove + ' ' + group.name); remove.append(Kit.icon('trash', 20));
      remove.onclick = () => { scanned = scanned.filter(entry => entry.item?.id_material !== group.id); renderScanned(); code.focus(); };
      row.append(node('b', '', group.name), node('span', 'ms-scanned-packs', phrase('pack', group.packs)), node('span', 'ms-scanned-quantity', format(group.quantity) + ' ' + group.unit), remove);
      return row;
    }));
    zero.hidden = !left.length;
    $('msZeroCount').textContent = phrase('zero', left.length);
    $('msZeroNames').replaceChildren(...left.map(line => line.name).sort((a, b) => collator.compare(a, b)).flatMap((name, index) => index ? [document.createElement('br'), name] : [name]));
    $('msScannerProgress').textContent = messages.count_of.replace('{done}', format(groups.length)).replace('{total}', format(screen.lines.length));
    scannedList.hidden = scannerActions.hidden = !groups.length;
    saveScanner.disabled = !screen.has_shift || scanned.some(entry => !entry.item);
  }
  // Every scan is checked at once. A code nobody knows is said and dropped; a failed check keeps the scan and offers to try again.
  async function checkCodes() {
    const revision = ++scanRevision, sent = [...scanned];
    saveScanner.disabled = true;
    try {
      const result = await request('/ajax/material-stocktaking/preview', { codes: sent.map(entry => entry.code) });
      if (revision !== scanRevision) return;
      const pool = [...result.items];
      sent.forEach((entry, index) => {
        const at = pool.findIndex(item => item.code === entry.code);
        entry.item = at >= 0 ? pool.splice(at, 1)[0] : result.items.length === sent.length ? result.items[index] : null;
      });
      const known = scanned.filter(entry => entry.item || !sent.includes(entry));
      show(known.length < scanned.length ? messages.unknown_code : '');
      scanned = known;
    } catch (result) {
      if (revision !== scanRevision) return;
      if (['no_recognised_codes', 'invalid_codes'].includes(result.reason) || [400, 404, 422].includes(result.status)) {
        scanned = scanned.filter(entry => entry.item); show(messages.unknown_code);
      } else if (result.reason !== 'shift_required') show(messages.check_failed, 'error', { onClick: () => { code.focus({ preventScroll: true }); checkCodes(); } });
    }
    renderScanned();
  }
  function addCode() {
    const value = code.value.trim();
    code.focus(); if (!value) return;
    if (value.length > 160) { show(messages.invalid_codes); return; }
    scanned.push({ code: value, item: null }); code.value = ''; checkCodes();
  }
  $('msAddCode').onclick = addCode;
  // A tap elsewhere gives the field back, so the next scan is never typed into the void.
  zero.querySelector('summary').addEventListener('click', event => { if (event.detail) code.focus({ preventScroll: true }); });
  code.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); addCode(); } });

  // ── Manual count ──────────────────────────────────────────────────────
  // Categories in alphabetical order, « Sans catégorie » last; materials by name inside each category.
  const NONE = '\u0000none';
  const categoryKey = line => line.category || NONE;
  const categoryName = key => key === NONE ? messages.uncategorized : key;
  const categories = [...new Set(screen.lines.map(categoryKey))].sort((a, b) => (a === NONE) - (b === NONE) || collator.compare(a, b));
  const categoryOrder = new Map(categories.map((key, index) => [key, index]));
  const lines = screen.lines.slice().sort((a, b) => categoryOrder.get(categoryKey(a)) - categoryOrder.get(categoryKey(b)) || collator.compare(a.name, b.name) || a.id_material - b.id_material);
  const fold = text => String(text).toLocaleLowerCase(lang).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u0153/g, 'oe').replace(/\u00e6/g, 'ae');
  const folded = new Map(lines.map(line => [line.id_material, fold(line.name)]));
  const manualQuantities = Object.fromEntries(screen.lines.map(line => [String(line.id_material), '']));
  const isCounted = line => manualQuantities[String(line.id_material)] !== '';
  const filters = { status: 'all', category: '' };
  let shownLines = [], lastLineId = null;

  const searchTerm = () => fold(search.value.trim());
  const matches = (line, f = filters, term = searchTerm()) =>
    (!f.category || categoryKey(line) === f.category) && (f.status === 'all' || (f.status === 'done') === isCounted(line)) && (!term || folded.get(line.id_material).includes(term));
  const countWith = extra => { const f = { ...filters, ...extra }, term = searchTerm(); let n = 0; for (const line of lines) if (matches(line, f, term)) n++; return n; };
  const materialsText = n => messages[plural.select(n) === 'one' ? 'material_count' : 'materials_count'].replace('{count}', String(n));
  const statusLabel = value => messages[{ all: 'status_all', todo: 'status_todo', done: 'status_done' }[value]];
  const activeFilters = () => (filters.status !== 'all') + (filters.category !== '');

  function updateManualProgress() {
    const total = screen.lines.length, left = total - screen.lines.filter(isCounted).length;
    manualProgress.textContent = left ? phrase('left', left) : messages.count_of.replace('{done}', format(total)).replace('{total}', format(total));
    manualProgress.classList.toggle('is-left', left > 0);
    nextManual.disabled = !screen.has_shift || !left;
  }
  // As expected: the button turns green. Different: the gap is written next to what was expected. Not counted: nothing.
  function setState(row, line, state, expected) {
    const value = manualQuantities[String(line.id_material)];
    const delta = value === '' ? null : Number(value) - Number(line.current_quantity), different = delta !== null && Math.abs(delta) > .00001;
    row.dataset.counted = String(value !== ''); row.dataset.difference = String(different);
    state.textContent = different ? format(delta, true) + ' ' + line.unit : '';
    expected.setAttribute('aria-pressed', String(delta !== null && !different));
  }
  function buildRow(line) {
    const row = node('div', 'ms-row'), name = node('div', 'ms-name'), group = node('div', 'ms-quantity'), stepper = node('div', 'k-step'), state = node('span', 'ms-state'), meta = node('span', 'ms-meta', messages.kux_expected + ' ');
    row.dataset.row = line.id_material;
    name.append(node('strong', '', line.name), meta, state);
    // The number and its unit stay together, and only break when they do not fit.
    meta.append(node('span', '', format(line.current_quantity) + ' ' + line.unit));
    const input = document.createElement('input');
    input.type = 'number'; input.min = '0'; input.step = '0.0001'; input.inputMode = 'decimal';
    input.value = manualQuantities[String(line.id_material)]; input.dataset.materialId = line.id_material;
    input.setAttribute('aria-label', line.name); input.disabled = !screen.has_shift;
    // An emptied field stays « not counted »: it never becomes a 0.
    const keep = () => {
      const wrong = !input.checkValidity();
      manualQuantities[String(line.id_material)] = wrong ? '' : input.value;
      if (wrong) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
      setState(row, line, state, expected); updateManualProgress();
    };
    input.addEventListener('input', keep);
    const control = (iconName, change, label) => {
      const button = document.createElement('button'); button.type = 'button'; button.append(Kit.icon(iconName, 20)); button.disabled = !screen.has_shift;
      button.setAttribute('aria-label', label + ' ' + line.name);
      button.onclick = () => { input.value = change(); keep(); };
      return button;
    };
    // Adding 0.1 to 2.2 must give 2.3, not 2.3000000000000003.
    const add = step => String(Math.max(0, Math.round((Number(input.value || 0) + step) * 1e4) / 1e4));
    const expected = control('check', () => quantityForInput(line.current_quantity), messages.kux_as_expected);
    expected.className = 'ms-expected'; expected.append(node('span', '', messages.kux_as_expected));
    stepper.append(control('minus', () => add(-1), '\u2212 1'), input, control('plus', () => add(1), '+ 1'));
    group.append(expected, stepper);
    row.append(name, group); setState(row, line, state, expected);
    return row;
  }
  function renderManual() {
    const term = searchTerm(), fragment = document.createDocumentFragment();
    shownLines = lines.filter(line => matches(line, filters, term));
    let section = null, current = null;
    for (const line of shownLines) {
      const key = categoryKey(line);
      if (key !== current) {
        current = key; section = document.createElement('section'); section.className = 'ms-group';
        const heading = document.createElement('h2'); heading.className = 'ms-group-title'; heading.tabIndex = -1; heading.textContent = categoryName(key);
        section.append(heading); fragment.append(section);
      }
      section.append(buildRow(line));
    }
    if (!shownLines.length) { const empty = document.createElement('p'); empty.className = 'k-empty ms-empty'; empty.tabIndex = -1; empty.setAttribute('role', 'status'); empty.textContent = messages.filter_empty; fragment.append(empty); }
    manualLines.replaceChildren(fragment);
    renderFilterState(); updateManualProgress();
  }
  // The active filter stays visible above the list, with one button to clear it.
  function renderFilterState() {
    const active = activeFilters();
    filterLabel.textContent = messages.filters + (active ? ' · ' + active : '');
    filterOpen.dataset.active = String(active > 0);
    const searching = search.value.trim() !== '';
    filterResult.hidden = !active && !searching;
    const names = [];
    if (filters.category) names.push(categoryName(filters.category));
    if (filters.status !== 'all') names.push(statusLabel(filters.status));
    const count = document.createElement('strong'); count.textContent = materialsText(shownLines.length);
    filterSummary.replaceChildren(...(names.length ? [names.join(' · ') + ' · '] : []), count);
  }

  // Free band between the sticky top bar and the action bar (8 px above the tab bar).
  function band() {
    const top = document.querySelector('.app-topbar')?.getBoundingClientRect().bottom || 0;
    const tabbar = document.querySelector('.app-tabbar-bar'), fixed = tabbar && getComputedStyle(tabbar).position === 'fixed';
    const bottom = innerHeight - (fixed ? tabbar.getBoundingClientRect().height + 8 : 0) - actions.getBoundingClientRect().height;
    return { top: Math.max(0, top), bottom };
  }
  function measureBars() {
    const { top, bottom } = band();
    manual.style.setProperty('--ms-top', Math.round(top) + 'px');
    manual.style.setProperty('--ms-bottom', Math.round(innerHeight - bottom) + 'px');
  }
  if ('ResizeObserver' in window) { const observer = new ResizeObserver(measureBars); [actions, document.querySelector('.app-topbar'), document.querySelector('.app-tabbar-bar')].forEach(n => n && observer.observe(n)); }
  addEventListener('resize', measureBars); measureBars();
  // Brings a row to the middle of the free band, so it is never under the footer or the top bar.
  function reveal(element) {
    const { top, bottom } = band(), rect = element.getBoundingClientRect();
    const delta = rect.height > bottom - top - 24 ? rect.top - top - 12 : (rect.top + rect.bottom) / 2 - (top + bottom) / 2;
    if (Math.abs(delta) > 1) scrollBy({ top: delta, behavior: 'auto' });
  }
  function focusLine(line) {
    const input = manualLines.querySelector('input[data-material-id="' + line.id_material + '"]'); if (!input) return false;
    reveal(input.closest('.ms-row')); input.focus({ preventScroll: true }); lastLineId = line.id_material; return true;
  }
  // « Matière suivante à compter »: the next uncounted line after the last one used, in the filtered list first.
  // When the filtered list is done, the filter moves to the category of the next uncounted line.
  function focusMissing() {
    const index = shownLines.findIndex(line => line.id_material === lastLineId);
    let target = shownLines.slice(index + 1).find(line => !isCounted(line)) || shownLines.find(line => !isCounted(line));
    if (!target) {
      target = lines.find(line => !isCounted(line)); if (!target) return false;
      filters.category = categoryKey(target); if (filters.status === 'done') filters.status = 'all'; search.value = ''; renderManual();
    }
    return focusLine(target);
  }
  manualLines.addEventListener('focusin', event => { const row = event.target.closest('.ms-row'); if (row) lastLineId = Number(row.dataset.row); });

  // ── Filter drawer ─────────────────────────────────────────────────────
  function tile(key, value, label, count) {
    const button = document.createElement('button'), text = document.createElement('span'), amount = document.createElement('small');
    button.type = 'button'; button.className = 'k-tile ms-filter-tile'; button.dataset.filterKey = key; button.dataset.filterValue = value;
    button.setAttribute('aria-pressed', String(filters[key] === value)); button.setAttribute('aria-label', label + ', ' + materialsText(count));
    text.className = 'ms-filter-tile-label'; text.textContent = label;
    amount.textContent = String(count); button.append(text, amount);
    button.addEventListener('click', () => choose(key, value));
    return button;
  }
  function drawDrawer() {
    statusTiles.replaceChildren(...['all', 'todo', 'done'].map(value => tile('status', value, statusLabel(value), countWith({ status: value }))));
    categoryTiles.replaceChildren(tile('category', '', messages.all_categories, countWith({ category: '' })), ...categories.map(key => tile('category', key, categoryName(key), countWith({ category: key }))));
    const shown = countWith({});
    filterApply.textContent = messages[plural.select(shown) === 'one' ? 'show_material' : 'show_materials'].replace('{count}', String(shown));
    filterReset.disabled = !activeFilters();
  }
  // On a touch screen the step title takes focus, so no keyboard opens over the tiles.
  function stepFocus(section) {
    const pressed = section.querySelector('.ms-filter-tile[aria-pressed="true"]') || section.querySelector('.ms-filter-tile');
    const target = matchMedia('(pointer: coarse)').matches ? section.querySelector('h3') : pressed;
    if (!target.matches('button')) target.tabIndex = -1;
    target.focus({ preventScroll: true });
  }
  function focusStep(section) {
    section.scrollIntoView({ block: 'start', behavior: reduceMotion() ? 'auto' : 'smooth' });
    stepFocus(section);
  }
  // One tap applies the choice; focus then moves to the next step (status → category → « Voir N matières »).
  function choose(key, value) {
    filters[key] = value; renderManual(); drawDrawer();
    if (key === 'status') focusStep(drawerBody.querySelector('[data-filter-section="category"]'));
    else filterApply.focus({ preventScroll: true });
  }
  function openDrawer() {
    drawDrawer(); Kit.open(drawer); drawerBody.parentElement.scrollTop = 0;
    stepFocus(drawerBody.querySelector('[data-filter-section="status"]'));
  }
  // « Voir N matières »: close, then the filtered list starts right under the top bar; its first heading takes focus.
  function showList() {
    drawer.close('apply');
    filterBar.scrollIntoView({ block: 'start' });
    (manualLines.querySelector('.ms-group-title') || manualLines.querySelector('.ms-empty') || filterOpen).focus({ preventScroll: true });
  }
  filterOpen.addEventListener('click', openDrawer);
  filterApply.addEventListener('click', showList);
  drawer.addEventListener('close', () => { if (drawer.returnValue !== 'apply') filterOpen.focus({ preventScroll: true }); drawer.returnValue = ''; });
  filterReset.addEventListener('click', () => { filters.status = 'all'; filters.category = ''; renderManual(); drawDrawer(); stepFocus(drawerBody.querySelector('[data-filter-section="status"]')); });
  filterClear.addEventListener('click', () => { filters.status = 'all'; filters.category = ''; search.value = ''; renderManual(); search.focus({ preventScroll: true }); });
  search.addEventListener('input', event => { if (!event.isComposing) renderManual(); });
  // A short placeholder on a phone, so it is never cut; the label keeps the full name for screen readers.
  const narrow = matchMedia('(max-width: 600px)'), placeholder = () => { search.placeholder = narrow.matches ? messages.search_short : messages.search; };
  placeholder(); narrow.addEventListener('change', placeholder);

  // ── Tabs, save, session ───────────────────────────────────────────────
  tabs.forEach(tab => tab.addEventListener('click', () => {
    tabs.forEach(item => item.setAttribute('aria-selected', String(item === tab)));
    scanner.hidden = tab.dataset.pane !== 'scanner'; manual.hidden = tab.dataset.pane !== 'manual'; measureBars();
    if (!scanner.hidden) code.focus({ preventScroll: true });
  }));
  // The window says what saving replaces; only its bordeaux button writes.
  const confirmBox = $('msConfirm'), confirmSave = $('msConfirmSave'), confirmZero = $('msConfirmZero');
  // La page se recharge juste après l'enregistrement : une note le redit sur la page neuve, une seule fois.
  const savedNote = 'kitchen:stocktaking-saved';
  let sending = null, saved = false;
  function ask(payload, button, warning, zeroCount = 0) {
    sending = { payload, button };
    $('msConfirmText').textContent = warning;
    confirmZero.hidden = !zeroCount; confirmZero.textContent = zeroCount ? phrase('zero', zeroCount) : '';
    Kit.open(confirmBox);
  }
  confirmSave.addEventListener('click', async () => {
    if (!sending) return;
    const { payload, button } = sending; sending = null;
    Kit.close(confirmBox, true); button.disabled = true;
    try { await request('/ajax/material-stocktaking/save', payload); saved = true; show(messages.saved, 'ok'); sessionStorage.setItem(savedNote, '1'); setTimeout(() => window.location.reload(), 600); }
    catch (result) { if (result.reason !== 'shift_required') show(result.reason === 'no_recognised_codes' ? messages.unknown_code : messages[result.reason] || messages.failed); button.disabled = false; }
  });
  saveScanner.onclick = () => ask({ type: 'scanner', codes: scanned.map(entry => entry.code) }, saveScanner, messages.scanner_warning, uncountedByScan().length);
  nextManual.onclick = focusMissing;
  // Every material must be counted: saving first shows the next one still to count.
  saveManual.onclick = () => { if (!screen.lines.some(line => !isCounted(line))) ask({ type: 'manual', quantities: manualQuantities }, saveManual, messages.manual_warning); else focusMissing(); };
  // A count under way is not lost by a tap elsewhere: the browser asks first.
  window.addEventListener('beforeunload', event => { if (!saved && (scanned.length || screen.lines.some(isCounted))) { event.preventDefault(); event.returnValue = ''; } });
  window.addEventListener('kitchen:worker-session-restored', () => {
    screen.has_shift = true;
    [code, $('msAddCode'), saveManual].forEach(element => { element.disabled = false; });
    tabs.forEach(tab => tab.disabled = false); renderManual(); renderScanned();
  });
  renderManual(); renderScanned();
  if (sessionStorage.getItem(savedNote)) { sessionStorage.removeItem(savedNote); show(messages.saved, 'ok'); }
})();
