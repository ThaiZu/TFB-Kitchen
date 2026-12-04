// Inventaire des matières premières (/material-stocktaking): scanner count, and a manual count
// with a search field and a « Filtres » drawer (count status, category), all filtered on the client.
(() => {
  'use strict';
  const data = JSON.parse(document.getElementById('msData').textContent);
  const root = data.root, messages = data.messages, screen = data.screen;
  const $ = id => document.getElementById(id);
  const tabs = [...document.querySelectorAll('.ms-tab')], scanner = $('msScanner'), manual = $('msManual'), notice = $('msNotice');
  const code = $('msCode'), codes = $('msCodes'), preview = $('msPreview'), previewResult = $('msPreviewResult'), scannerActions = $('msScannerActions');
  const manualLines = $('msManualLines'), manualProgress = $('msManualProgress'), nextManual = $('msNextManual'), saveManual = $('msSaveManual'), actions = $('msManualActions');
  const search = $('msSearch'), filterBar = $('msFilterBar'), filterOpen = $('msFilterOpen'), filterLabel = $('msFilterLabel'), filterResult = $('msFilterResult'), filterSummary = $('msFilterSummary'), filterClear = $('msFilterClear');
  const drawer = $('msFilterDrawer'), drawerBody = $('msFilterBody'), statusTiles = $('msStatusTiles'), categoryTiles = $('msCategoryTiles'), filterApply = $('msFilterApply'), filterReset = $('msFilterReset');
  const lang = document.documentElement.lang || undefined;
  const collator = new Intl.Collator(lang, { sensitivity: 'base', numeric: true }), plural = new Intl.PluralRules(lang);
  const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  const quantityForInput = value => { const number = Number(value); return Number.isFinite(number) && number >= 0 ? String(number) : '0'; };
  const format = value => Number(value).toLocaleString(undefined, { maximumFractionDigits: 4 });
  const show = (text, type = '') => { notice.hidden = false; notice.className = `ms-notice ${type ? 'ms-notice--' + type : ''}`; notice.textContent = text; };
  const request = async (path, payload) => {
    const response = await fetch(root + path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' }, body: JSON.stringify(payload) });
    const result = await response.json();
    if (!response.ok || result.success !== true) { if (result.reason === 'shift_required') window.dispatchEvent(new CustomEvent('kitchen:worker-session-expired')); throw result; }
    return result;
  };
  const icons = {
    search: 'M11 4.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13M16 16l4.5 4.5',
    todo: 'M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9',
    ok: 'M5 12l4 4L19 6',
    diff: 'M12 4L2.5 20h19zM12 10v4M12 17v.01',
  };
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); path.setAttribute('d', icons[name]); svg.append(path); return svg;
  }

  // ── Scanner ───────────────────────────────────────────────────────────
  let scanRevision = 0, scanned = [];
  function renderCodes() {
    codes.replaceChildren();
    scanned.forEach((value, index) => {
      const tag = document.createElement('span'), remove = document.createElement('button');
      tag.className = 'ms-code'; tag.textContent = value;
      remove.type = 'button'; remove.textContent = '×'; remove.setAttribute('aria-label', messages.remove);
      remove.onclick = () => { scanned.splice(index, 1); scanRevision++; previewResult.hidden = true; scannerActions.hidden = true; renderCodes(); if (scanned.length) preview.onclick(); };
      tag.append(remove); codes.append(tag);
    });
  }
  function addCode() {
    const value = code.value.trim(); if (!value) return;
    if (value.length > 160) { show(messages.invalid_codes, 'error'); return; }
    scanned.push(value); code.value = ''; code.focus(); previewResult.hidden = true; scannerActions.hidden = true; renderCodes(); preview.onclick();
  }
  preview.onclick = async () => {
    if (!scanned.length) { show(messages.invalid_codes, 'error'); return; }
    const revision = ++scanRevision; preview.disabled = true;
    try {
      const result = await request('/ajax/material-stocktaking/preview', { codes: [...scanned] });
      if (revision !== scanRevision) return;
      const grouped = {};
      result.items.forEach(item => { const key = `${item.id_material}:${item.package_size_in_base_unit}:${item.id_unit}`; if (!grouped[key]) grouped[key] = { ...item, quantity: 0 }; grouped[key].quantity += 1; });
      const table = document.createElement('table'); table.innerHTML = '<thead><tr><th></th><th></th><th></th></tr></thead><tbody></tbody>';
      [...table.querySelectorAll('th')].forEach((cell, index) => cell.textContent = [messages.material, messages.packs, messages.quantity][index]);
      Object.values(grouped).forEach(item => {
        const row = document.createElement('tr');
        [item.name, format(item.quantity), `${format(item.quantity * item.package_size_in_base_unit)} ${item.unit_name}`].forEach(value => { const cell = document.createElement('td'); cell.textContent = value; row.append(cell); });
        table.querySelector('tbody').append(row);
      });
      const uncounted = screen.lines.filter(line => !result.items.some(item => String(item.id_material) === String(line.id_material)));
      const remaining = document.createElement('p'); remaining.textContent = messages.kux_to_count + ' · ' + uncounted.map(line => line.name).join(', ');
      previewResult.replaceChildren(...(uncounted.length ? [table, remaining] : [table])); previewResult.hidden = false; scannerActions.hidden = false;
    } catch (result) {
      if (revision === scanRevision && result.reason !== 'shift_required') show(messages[result.reason] || messages.failed, 'error');
    } finally { if (revision === scanRevision || !scanned.length) preview.disabled = false; }
  };
  $('msAddCode').onclick = addCode;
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
    const done = screen.lines.filter(isCounted).length;
    manualProgress.textContent = messages.kux_counted.replace('{done}', String(done)).replace('{total}', String(screen.lines.length));
    nextManual.disabled = !screen.has_shift || done === screen.lines.length;
  }
  function setState(row, line, state) {
    const value = manualQuantities[String(line.id_material)];
    const delta = value === '' ? null : Number(value) - Number(line.current_quantity), different = delta !== null && Math.abs(delta) > .00001;
    row.dataset.counted = String(value !== ''); row.dataset.difference = String(different);
    const kind = delta === null ? 'todo' : different ? 'diff' : 'ok';
    const text = kind === 'todo' ? messages.kux_to_count : kind === 'ok' ? messages.kux_count_ok : messages.kux_variance + ' · ' + (delta > 0 ? '+' : '') + format(delta) + ' ' + line.unit;
    state.dataset.state = kind; state.replaceChildren(icon(kind), document.createTextNode(text));
  }
  function buildRow(line) {
    const row = document.createElement('div'), name = document.createElement('div'), group = document.createElement('div');
    row.className = 'ms-row'; row.dataset.row = line.id_material; name.className = 'ms-name'; group.className = 'ms-quantity';
    const title = document.createElement('strong'), meta = document.createElement('small'), state = document.createElement('small');
    title.textContent = line.name; meta.className = 'ms-meta'; state.className = 'ms-state';
    meta.textContent = messages.kux_expected + ' · ' + format(line.current_quantity) + ' ' + line.unit;
    name.append(title, meta, state);
    const input = document.createElement('input');
    input.type = 'number'; input.min = '0'; input.step = '0.0001'; input.inputMode = 'decimal';
    input.value = manualQuantities[String(line.id_material)]; input.dataset.materialId = line.id_material;
    input.setAttribute('aria-label', line.name); input.disabled = !screen.has_shift;
    const keep = () => {
      manualQuantities[String(line.id_material)] = input.validity.badInput || !input.checkValidity() ? '' : input.value;
      setState(row, line, state); updateManualProgress();
    };
    input.addEventListener('input', keep);
    const control = (text, change, label = text) => {
      const button = document.createElement('button'); button.type = 'button'; button.textContent = text; button.disabled = !screen.has_shift;
      button.setAttribute('aria-label', label + ' ' + line.name);
      button.onclick = () => { input.value = change(); keep(); };
      return button;
    };
    const expected = control(messages.kux_as_expected, () => quantityForInput(line.current_quantity)); expected.className = 'ms-expected';
    group.append(control('−', () => Math.max(0, Number(input.value || 0) - 1)), input, control('+', () => Number(input.value || 0) + 1), expected);
    row.append(name, group); setState(row, line, state);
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
        const heading = document.createElement('h2'); heading.className = 'kux-subheading ms-group-title'; heading.tabIndex = -1; heading.textContent = categoryName(key);
        section.append(heading); fragment.append(section);
      }
      section.append(buildRow(line));
    }
    if (!shownLines.length) { const empty = document.createElement('p'); empty.className = 'ms-empty'; empty.tabIndex = -1; empty.setAttribute('role', 'status'); empty.textContent = messages.filter_empty; fragment.append(empty); }
    manualLines.replaceChildren(fragment);
    renderFilterState(); updateManualProgress();
  }
  // The active filter stays visible above the list, with one button to clear it.
  function renderFilterState() {
    const active = activeFilters();
    filterLabel.textContent = messages.filters + (active ? ' (' + active + ')' : '');
    filterOpen.dataset.active = String(active > 0);
    const searching = search.value.trim() !== '';
    filterResult.hidden = !active && !searching;
    const names = [];
    if (filters.category) names.push(categoryName(filters.category));
    if (filters.status !== 'all') names.push(statusLabel(filters.status));
    const count = document.createElement('strong'); count.textContent = materialsText(shownLines.length);
    filterSummary.replaceChildren(...(names.length ? [names.join(' · ') + ' · '] : []), count);
  }

  // Free band between the sticky top bar and the sticky footer (which sits on the tab bar).
  function band() {
    const top = document.querySelector('.app-topbar')?.getBoundingClientRect().bottom || 0;
    const tabbar = document.querySelector('.app-tabbar-bar'), fixed = tabbar && getComputedStyle(tabbar).position === 'fixed';
    const bottom = innerHeight - (fixed ? tabbar.getBoundingClientRect().height : 0) - actions.getBoundingClientRect().height;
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
  function tile(key, value, label, count, iconName) {
    const button = document.createElement('button'), text = document.createElement('span'), amount = document.createElement('small');
    button.type = 'button'; button.className = 'ms-filter-tile'; button.dataset.filterKey = key; button.dataset.filterValue = value;
    button.setAttribute('aria-pressed', String(filters[key] === value)); button.setAttribute('aria-label', label + ', ' + materialsText(count));
    text.className = 'ms-filter-tile-label'; if (iconName) text.append(icon(iconName)); const words = document.createElement('span'); words.textContent = label; text.append(words);
    amount.textContent = String(count); button.append(text, amount);
    button.addEventListener('click', () => choose(key, value));
    return button;
  }
  function drawDrawer() {
    statusTiles.replaceChildren(...['all', 'todo', 'done'].map(value => tile('status', value, statusLabel(value), countWith({ status: value }), value === 'done' ? 'ok' : value === 'todo' ? 'todo' : '')));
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
    drawDrawer(); drawer.showModal(); drawerBody.scrollTop = 0;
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
  $('msFilterClose').addEventListener('click', () => drawer.close());
  drawer.addEventListener('click', event => { if (event.target === drawer) drawer.close(); });
  drawer.addEventListener('close', () => { if (drawer.returnValue !== 'apply') filterOpen.focus({ preventScroll: true }); drawer.returnValue = ''; });
  filterReset.addEventListener('click', () => { filters.status = 'all'; filters.category = ''; renderManual(); drawDrawer(); stepFocus(drawerBody.querySelector('[data-filter-section="status"]')); });
  filterClear.addEventListener('click', () => { filters.status = 'all'; filters.category = ''; search.value = ''; renderManual(); search.focus({ preventScroll: true }); });
  search.addEventListener('input', event => { if (!event.isComposing) renderManual(); });
  // A short placeholder on a phone, so it is never cut; the label keeps the full name for screen readers.
  const narrow = matchMedia('(max-width: 600px)'), placeholder = () => { search.placeholder = narrow.matches ? messages.search_short : messages.search; };
  placeholder(); narrow.addEventListener('change', placeholder);

  // ── Tabs, save, session ───────────────────────────────────────────────
  tabs.forEach(tab => tab.addEventListener('click', () => {
    tabs.forEach(item => { item.classList.toggle('is-active', item === tab); item.setAttribute('aria-selected', String(item === tab)); });
    scanner.hidden = tab.dataset.pane !== 'scanner'; manual.hidden = tab.dataset.pane !== 'manual'; measureBars();
  }));
  async function save(payload, button) {
    if (!confirm(messages.confirm_save)) return;
    button.disabled = true;
    try { await request('/ajax/material-stocktaking/save', payload); show(messages.saved, 'success'); setTimeout(() => window.location.reload(), 600); }
    catch (result) { if (result.reason !== 'shift_required') show(messages[result.reason] || messages.failed, 'error'); button.disabled = false; }
  }
  $('msSaveScanner').onclick = () => save({ type: 'scanner', codes: scanned }, $('msSaveScanner'));
  nextManual.onclick = focusMissing;
  // Every material must be counted: saving first shows the next one still to count.
  saveManual.onclick = () => { if (!screen.lines.some(line => !isCounted(line))) save({ type: 'manual', quantities: manualQuantities }, saveManual); else focusMissing(); };
  window.addEventListener('kitchen:worker-session-restored', () => {
    screen.has_shift = true;
    [code, $('msAddCode'), preview, $('msSaveScanner'), saveManual].forEach(element => { element.disabled = false; });
    tabs.forEach(tab => tab.disabled = false); renderManual();
  });
  renderManual(); renderCodes();
})();
