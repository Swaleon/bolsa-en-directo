/* Vista Listas: carpetas (Favoritos + personalizadas) y alertas. */
(() => {
  const A = App, h = A.h, S = () => A.state;
  let chipsEl, headEl, bodyEl;
  const SORTS = { manual: 'Manual', name: 'Nombre', chg: '% del día', price: 'Precio' };

  const cur = () => S().folders.find(f => f.id === S().curFolder) || A.fav();

  function drawChips() {
    chipsEl.replaceChildren(...S().folders.map(f => { const b = h('button', { class: 'folder-chip' + (S().curFolder === f.id ? ' on' : ''), style: `--fc:${f.color}`,
      onclick: () => { S().curFolder = f.id; A.save(); draw(); } }, h('span', null, f.icon), f.name, h('span', { class: 'count' }, f.items.length));
      A.longPress(b, () => A.menu(f.name, [f.id !== 'fav' && { icon: 'edit', label: 'Editar carpeta', fn: () => A.editFolder(f) }, { icon: 'drag', label: 'Ordenar carpetas…', fn: orderFolders }])); return b; }),
    h('button', { class: 'folder-chip add', 'aria-label': 'Nueva carpeta', onclick: () => A.editFolder(null) }, A.icon('plus')));
    A.$('.folder-chip.on', chipsEl)?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }

  function sorted(f) {
    const it = [...f.items], s = f.sort || 'manual';
    if (s === 'name') it.sort((a, b) => A.nameOf(a).localeCompare(A.nameOf(b)));
    if (s === 'chg') it.sort((a, b) => (A.pct(A.quotes[b]) ?? -1e9) - (A.pct(A.quotes[a]) ?? -1e9));
    if (s === 'price') it.sort((a, b) => (A.quotes[b]?.price ?? -1) - (A.quotes[a]?.price ?? -1));
    return it;
  }

  const addTo = f => A.openSearch(s => { if (!f.items.includes(s)) { f.items.push(s); A.save(); A.emit('folders'); A.refreshNow(); A.toast('Añadido a ' + f.name); } }, 'Añadir a ' + f.name);
  function drawFolder() { drawHead(); drawBody(); }
  let sumEl;
  function updateSummary() {
    const f = cur(); if (!f || !sumEl) return;
    const ps = f.items.map(s => A.pct(A.quotes[s])).filter(p => p != null);
    const ups = ps.filter(p => p > 0).length, avg = ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : null;
    sumEl.replaceChildren(`${f.items.length} valores` + (ps.length ? ` · ${ups} ▲  ${ps.length - ups} ▼ · media` : ''), ...(avg != null ? [A.chip(avg, 'inline')] : []));
  }
  function orderFolders() {
    A.orderSheet('Ordenar carpetas', S().folders.map(f => ({ label: f.name, sub: f.items.length + ' valores', lead: f.icon })), (from, to) => { A.moveItem(S().folders, from, to); A.save(); drawChips(); });
  }
  function drawHead() {
    const f = cur(), add = () => addTo(f);
    sumEl = h('div', { class: 'sub' });
    headEl.replaceChildren(h('div', { class: 'folder-head', style: `--fc:${f.color}` },
      h('span', { class: 'folder-ico big' }, f.icon),
      h('div', { class: 'grow' }, h('h2', null, f.name), sumEl),
      f.id !== 'fav' ? h('button', { class: 'icon-btn', 'aria-label': 'Editar', onclick: () => A.editFolder(f) }, A.icon('edit')) : null),
    h('div', { class: 'row gap wrap pad-x action-row' },
      h('button', { class: 'btn sm primary', onclick: add }, A.icon('plus'), 'Añadir'),
      h('button', { class: 'btn sm', onclick: () => A.openFolderAsTab(f) }, A.icon('grid4'), 'Ver como gráficos'),
      h('button', { class: 'btn sm', onclick: () => A.menu('Ordenar por', Object.entries(SORTS).map(([k, l]) => ({ label: l, active: (f.sort || 'manual') === k, fn: () => { f.sort = k; A.save(); drawFolder(); } }))) },
        A.icon('swap'), SORTS[f.sort || 'manual'])));
    updateSummary();
  }
  function drawBody() {
    const f = cur(), add = () => addTo(f);
    if (!f.items.length) {
      bodyEl.replaceChildren(h('div', { class: 'empty' }, h('div', { class: 'empty-ico' }, f.icon), h('b', null, 'Carpeta vacía'),
        h('p', null, 'Añade acciones, índices o criptomonedas para seguirlos aquí.'), h('button', { class: 'btn primary', onclick: add }, A.icon('plus'), 'Añadir valor')));
      return;
    }
    const manual = (f.sort || 'manual') === 'manual';
    const card = h('div', { class: 'card list-card sortable' }, ...sorted(f).map(s => A.quoteRow(s, {
      cls: 'sortable-item', tail: A.dragHandle(),
      onMenu: sym => A.symbolMenu(sym, [
        manual && f.items.indexOf(sym) > 0 && { icon: 'back', label: 'Subir en la lista', fn: () => { const i = f.items.indexOf(sym); [f.items[i - 1], f.items[i]] = [f.items[i], f.items[i - 1]]; A.save(); drawFolder(); } },
        manual && f.items.indexOf(sym) < f.items.length - 1 && { icon: 'open', label: 'Bajar en la lista', fn: () => { const i = f.items.indexOf(sym); [f.items[i + 1], f.items[i]] = [f.items[i], f.items[i + 1]]; A.save(); drawFolder(); } },
        { icon: 'trash', label: 'Quitar de ' + f.name, danger: true, fn: () => { f.items = f.items.filter(x => x !== sym); A.save(); A.emit('folders'); } },
      ]),
    })));
    A.sortable(card, {
      onStart: () => { if ((f.sort || 'manual') !== 'manual') { f.items = sorted(f); f.sort = 'manual'; A.save(); } }, // arrastrar convierte el orden actual en manual
      onMove: (from, to) => { A.moveItem(f.items, from, to); A.save(); drawHead(); },
    });
    bodyEl.replaceChildren(card, h('p', { class: 'hint' }, 'Arrastra el asa ⠿ para reordenar · mantén pulsado un valor para más opciones.'));
  }

  function draw() { drawChips(); drawFolder(); }

  const V = A.views = A.views || {};
  V.lists = {
    mount(el) {
      chipsEl = h('div', { class: 'folder-chips scroll' });
      headEl = h('div'); bodyEl = h('div', { class: 'content-col' });
      el.append(h('header', { class: 'topbar' }, h('div', { class: 'grow' }, h('h1', null, 'Listas'), h('div', { class: 'sub' }, 'Favoritos y carpetas')),
        h('button', { class: 'icon-btn', 'aria-label': 'Buscar', onclick: () => A.openSearch() }, A.icon('search')),
        A.settingsBtn(), h('button', { class: 'icon-btn', 'aria-label': 'Nueva carpeta', onclick: () => A.editFolder(null) }, A.icon('plus'))),
        h('div', { class: 'scroll-area' }, chipsEl, headEl, bodyEl));
      draw();
      A.on('folders', draw);
      let last = 0;
      A.on('quotes', () => { // re-ordenar/actualizar cabecera sin redibujar demasiado
        if (A.currentView !== 'lists' || Date.now() - last < 3000 || A.touching() || A.sheetOpen()) return; last = Date.now();
        const f = cur();
        if (A.dragging) return;
        updateSummary(); if ((f.sort || 'manual') !== 'manual') drawBody();
      });
    },
    symbols() { return cur().items; },
  };
})();
