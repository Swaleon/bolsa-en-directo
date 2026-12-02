/* Vista Mercados: destacados, filtros por región y lista de índices con minigráfico. */
(() => {
  const A = App, h = A.h;
  const HERO = ['^IXIC', '^NYA', '^GSPC', '^IBEX', 'BTC-USD'];
  const rows = new Map(); // sym -> [{price, chip, canvas, sess}]

  // Fila reutilizable (también la usan las listas)
  A.quoteRow = (sym, opts = {}) => {
    const name = h('div', { class: 'ttl' }, A.nameOf(sym));
    const sub = h('div', { class: 'sub' }, opts.sub || sym.replace(/^\^/, ''));
    const cv = h('canvas', { class: 'spark' });
    const price = h('div', { class: 'price' }, '–');
    const chip = h('span', { class: 'chip' }, '–');
    const el = h('div', { class: 'row-item quote' + (opts.cls ? ' ' + opts.cls : ''), onclick: () => (opts.onTap || A.openDetail)(sym) },
      opts.lead || null,
      h('div', { class: 'grow ellipsis' }, name, sub), cv, h('div', { class: 'right' }, price, chip),
      opts.tail || null);
    A.longPress(el, () => (opts.onMenu || A.symbolMenu)(sym));
    const ref = { el, name, sub, cv, price, chip, showSess: opts.showSess };
    (rows.get(sym) || rows.set(sym, []).get(sym)).push(ref);
    paint(sym, ref);
    return el;
  };
  function paint(sym, r) {
    const q = A.quotes[sym]; if (!q || q.price == null) return;
    const p = A.pct(q);
    r.name.textContent = A.nameOf(sym);
    r.price.textContent = A.fmt(q.price);
    r.chip.textContent = A.fmtPct(p);
    r.chip.className = 'chip ' + (p > 0 ? 'up' : p < 0 ? 'down' : '');
    const ext = A.extEl(q, 'inline');
    if (r.showSess) { const s = A.session(q); r.sub.replaceChildren(h('span', { class: 'dot-status ' + s.phase }), sym.replace(/^\^/, '') + (s.label ? ' · ' + s.label : '')); }
    else if (ext || r.hadExt) r.sub.replaceChildren(sym.replace(/^\^/, ''), ext || '');
    r.hadExt = !!ext;
    if (r.el.isConnected) A.spark(r.cv, q.closes, q.prev);
  }
  A.paintRows = () => {
    for (const [sym, list] of rows) {
      for (let i = list.length - 1; i >= 0; i--) { if (!list[i].el.isConnected) list.splice(i, 1); else paint(sym, list[i]); }
      if (!list.length) rows.delete(sym);
    }
  };
  A.on('quotes', A.paintRows);
  A.on('theme', A.paintRows);

  // Menú contextual común para un valor
  A.symbolMenu = (sym, extra = []) => A.menu(A.nameOf(sym), [
    { icon: 'chart', label: 'Ver ficha', fn: () => A.openDetail(sym) },
    { icon: 'star', label: A.isFav(sym) ? 'Quitar de Favoritos' : 'Añadir a Favoritos', fn: () => A.toggleFav(sym) },
    { icon: 'folder', label: 'Guardar en lista…', fn: () => A.openFolderPicker(sym) },
    { icon: 'bell', label: 'Crear alerta', fn: () => A.openAlert(sym) },
    { icon: 'open', label: 'Abrir en Gráficos', fn: () => A.openInCharts(sym) },
    ...extra,
  ]);

  const V = A.views = A.views || {};
  let root, heroEl, listEl, upd;
  V.markets = {
    mount(el) {
      root = el;
      upd = h('div', { class: 'sub' }, 'Conectando…');
      const top = h('header', { class: 'topbar' },
        h('div', { class: 'grow' }, h('h1', null, 'Mercados'), upd),
        h('button', { class: 'icon-btn', 'aria-label': 'Buscar', onclick: () => A.openSearch() }, A.icon('search')), A.settingsBtn());
      heroEl = h('div', { class: 'hero-scroll' });
      const filters = h('div', { class: 'pills scroll pad-x' });
      [['all', 'Todos'], ...A.REGIONS.map(r => [r.id, r.name])].forEach(([id, n]) => filters.append(h('button', { class: 'pill', 'data-f': id,
        onclick: () => { A.state.marketsFilter = id; A.save(); markF(); drawList(); } }, n)));
      const markF = () => A.$$('button', filters).forEach(b => b.classList.toggle('on', b.dataset.f === A.state.marketsFilter));
      listEl = h('div', { class: 'content-col' });
      el.append(top, h('div', { class: 'scroll-area' }, heroEl, filters, listEl));
      markF(); drawHero(); drawList();
      A.on('quotes', () => { upd.textContent = 'Actualizado ' + new Date().toLocaleTimeString('es-ES'); paintHero(); });
      A.on('theme', paintHero);
    },
    symbols() {
      const f = A.state.marketsFilter;
      return [...HERO, ...A.REGIONS.filter(r => f === 'all' || r.id === f).flatMap(r => r.items.map(i => i[0]))];
    },
  };

  const heroCards = [];
  function drawHero() {
    heroEl.replaceChildren();
    HERO.forEach(sym => {
      const cv = h('canvas', { class: 'hero-spark' }), price = h('div', { class: 'hero-price' }, '–'), chip = h('span', { class: 'chip' }, '–'), sess = h('span', { class: 'dot-status' });
      const card = h('button', { class: 'hero-card', onclick: () => A.openDetail(sym) },
        h('div', { class: 'row between center' }, h('span', { class: 'hero-name' }, A.nameOf(sym)), sess), price, chip, cv);
      A.longPress(card, () => A.symbolMenu(sym));
      heroCards.push({ sym, cv, price, chip, sess }); heroEl.append(card);
    });
    paintHero();
  }
  function paintHero() {
    heroCards.forEach(c => {
      const q = A.quotes[c.sym]; if (!q?.price) return;
      const p = A.pct(q);
      c.price.textContent = A.fmt(q.price); c.chip.textContent = A.fmtPct(p); c.chip.className = 'chip ' + (p > 0 ? 'up' : p < 0 ? 'down' : '');
      c.sess.className = 'dot-status' + (A.session(q).open ? ' open' : '');
      A.spark(c.cv, q.closes, q.prev);
    });
  }
  function drawList() {
    const f = A.state.marketsFilter;
    listEl.replaceChildren(...A.REGIONS.filter(r => f === 'all' || r.id === f).map(r =>
      h('div', { class: 'card list-card' }, h('div', { class: 'card-title' }, r.name),
        ...r.items.map(([s]) => A.quoteRow(s, { showSess: true })))));
  }
})();
