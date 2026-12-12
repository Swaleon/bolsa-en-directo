/* Vista Gráficos: pestañas deslizables; cada pestaña admite hasta 50 gráficos con scroll vertical.
   Modo normal (gráfico completo) o modo simple (tarjetas con lo esencial). */
(() => {
  const A = App, h = A.h, S = () => A.state;
  let root, tabbar, track, dots, colSeg, simpleBtn;
  const pages = []; // [{el, grid, items:[Panel|Card]|null}]
  const simple = () => !!S().settings.simple;
  let needT; const needData = () => { clearTimeout(needT); needT = setTimeout(() => A.refreshNow(), 250); };

  // Gráficos/tarjetas que están en pantalla (viewport real; margen solo vertical para no contar pestañas vecinas)
  const io = new IntersectionObserver(entries => entries.forEach(e => e.target._item?.setVisible(e.isIntersecting)), { root: null, rootMargin: '300px 0px' });

  // ---------- Menú común de un gráfico ----------
  function itemMenu(it) {
    const tab = it.tab, c = it.cfg, idx = tab.panels.indexOf(c);
    const t = c.type || S().settings.chartType, ind = k => c.ind && c.ind[k] != null ? c.ind[k] : S().settings[k];
    const setInd = k => { c.ind = { ...(c.ind || {}), [k]: !ind(k) }; A.save(); it.box?.setOpts({ ind: c.ind }); };
    const setType = v => { c.type = v; A.save(); it.box?.setOpts({ type: v }); };
    A.menu(A.nameOf(c.s), [
      { icon: 'swap', label: 'Cambiar valor', fn: () => it.change() },
      { icon: 'chart', label: 'Ver ficha completa', fn: () => A.openDetail(c.s) },
      ...(simple() ? [] : [
        { icon: 'candles', label: 'Velas', active: t === 'candle', fn: () => setType('candle') },
        { icon: 'bars', label: 'Barras OHLC', active: t === 'bars', fn: () => setType('bars') },
        { icon: 'line', label: 'Línea', active: t === 'line', fn: () => setType('line') },
        { icon: 'area', label: 'Área', active: t === 'area', fn: () => setType('area') },
        { emoji: '〰️', label: 'SMA 20', active: ind('sma20'), fn: () => setInd('sma20') },
        { emoji: '〰️', label: 'SMA 50', active: ind('sma50'), fn: () => setInd('sma50') },
        { emoji: '〰️', label: 'EMA 20', active: ind('ema20'), fn: () => setInd('ema20') },
        { emoji: '📊', label: 'Volumen', active: ind('volume'), fn: () => setInd('volume') },
      ]),
      tab.panels.length > 1 && { icon: 'drag', label: 'Ordenar gráficos…', fn: () => orderPanels(tab) },
      tab.panels.length < A.MAX_PANELS && { icon: 'layers', label: 'Duplicar', fn: () => { tab.panels.splice(idx + 1, 0, JSON.parse(JSON.stringify(c))); A.save(); rebuildCur(); } },
      { icon: 'folder', label: 'Guardar en lista…', fn: () => A.openFolderPicker(c.s) },
      { icon: 'bell', label: 'Crear alerta', fn: () => A.openAlert(c.s) },
      tab.panels.length > 1 && { icon: 'trash', label: 'Quitar de la pestaña', danger: true, fn: () => { tab.panels.splice(idx, 1); A.save(); rebuildCur(); } },
    ]);
  }
  // Hoja compacta: arrastra el asa ⠿ para cambiar el orden (el gráfico es demasiado alto para arrastrarlo en pantalla)
  function orderPanels(tab) {
    A.orderSheet('Ordenar · ' + tab.name, tab.panels.map(p => ({ label: A.nameOf(p.s), sub: p.s.replace(/^\^/, '') })),
      (from, to) => { A.moveItem(tab.panels, from, to); A.save(); }, { onClose: () => rebuildCur() });
  }
  function orderTabs() {
    A.orderSheet('Ordenar pestañas', S().tabs.map(t => ({ label: t.name, sub: t.panels.length + ' gráficos' })), (from, to) => {
      const cur = S().tabs[S().curTab]; A.moveItem(S().tabs, from, to); S().curTab = S().tabs.indexOf(cur); A.save();
    }, { onClose: () => render() });
  }
  function changeSymbol(it) {
    A.openSearch(s => { it.cfg.s = s; A.save(); it.symbolChanged(); }, 'Cambiar valor');
  }

  // ---------- Modo normal: gráfico completo ----------
  class Panel {
    constructor(tab, cfg) {
      this.tab = tab; this.cfg = cfg; this.visible = false;
      this.ttl = h('span', { class: 'ttl' }); this.sub = h('span', { class: 'sub' });
      this.name = h('button', { class: 'p-name', onclick: () => this.change() }, this.ttl, this.sub);
      this.price = h('div', { class: 'price' }, '–'); this.chip = h('span', { class: 'chip' }, '–');
      this.star = h('button', { class: 'icon-btn sm star', 'aria-label': 'Favorito', onclick: () => this.star.classList.toggle('on', A.toggleFav(this.cfg.s)) }, A.icon('star'));
      this.ranges = h('div', { class: 'seg small scroll' });
      Object.keys(A.RANGES).forEach(k => this.ranges.append(h('button', { 'data-r': k, onclick: () => { this.cfg.r = k; A.save(); this.mark(); this.load(true); } }, k)));
      this.cv = h('div', { class: 'p-chart' }); this.msg = h('div', { class: 'overlay-msg' }, 'Cargando…'); this.cv.append(this.msg);
      this.el = h('div', { class: 'panel' },
        h('div', { class: 'p-head swipe-zone' }, this.name, h('div', { class: 'right' }, this.price, this.chip), this.star,
          h('button', { class: 'icon-btn sm', 'aria-label': 'Opciones', onclick: () => itemMenu(this) }, A.icon('more'))),
        h('div', { class: 'p-tools swipe-zone' }, this.ranges), this.cv);
      this.el._item = this;
      this.symbolChanged(true); this.mark();
    }
    change() { changeSymbol(this); }
    symbolChanged(first) {
      this.ttl.textContent = A.nameOf(this.cfg.s); this.sub.replaceChildren(this.cfg.s.replace(/^\^/, ''));
      this.star.classList.toggle('on', A.isFav(this.cfg.s));
      if (!first) { this.bars = null; if (this.box) this.load(true); }
    }
    mark() { A.$$('button', this.ranges).forEach(b => b.classList.toggle('on', b.dataset.r === this.cfg.r)); }
    setVisible(v) {
      this.visible = v; clearTimeout(this.killT);
      if (v && !this.box) {
        this.box = new A.ChartBox(this.cv, { type: this.cfg.type, ind: this.cfg.ind, compact: true });
        if (this.bars) { this.msg.hidden = true; this.box.setData(this.bars, true); this.load(false); } else this.load(true);
      } else if (!v && this.box) this.killT = setTimeout(() => { if (!this.visible && this.box) { this.box.destroy(); this.box = null; } }, 8000);
    }
    async load(reset) {
      if ((this.busy && !reset) || !this.box) return; this.busy = true;
      const my = this.seq = (this.seq || 0) + 1, s0 = this.cfg.s, r0 = this.cfg.r;
      if (reset) {
        // Pinta al instante lo último guardado (si lo hay) mientras llega el dato nuevo
        const c = A.chartCached(s0, r0);
        if (c?.bars.length) { this.msg.hidden = true; this.bars = c.bars; this.box.setData(c.bars, true); }
        else { this.msg.textContent = 'Cargando…'; this.msg.hidden = false; }
      }
      try {
        const d = await A.chart(s0, r0, reset ? {} : { bg: true });
        if (my !== this.seq || this.dead || !this.box) return;
        if (!d.bars.length) { this.msg.textContent = 'Sin datos'; this.msg.hidden = false; return; }
        this.msg.hidden = true; this.bars = d.bars;
        this.box.setData(d.bars, reset);
        const m = d.meta, ref = r0 === '1D' ? m.dayPrev : m.prev, p = (m.price - ref) / ref * 100;
        this.ttl.textContent = A.nameOf(s0);
        this.price.textContent = A.fmt(m.price);
        this.chip.textContent = A.fmtPct(p); this.chip.className = 'chip ' + (p > 0 ? 'up' : p < 0 ? 'down' : '');
        this.sub.replaceChildren(s0.replace(/^\^/, ''), A.extEl({ ...A.quotes[s0], ext: m.ext, start: m.start, end: m.end }, 'inline') || '');
      } catch (e) { if (my === this.seq && (reset || !this.bars)) { this.msg.textContent = e.message; this.msg.hidden = false; } }
      finally { if (my === this.seq) this.busy = false; }
    }
    destroy() { this.dead = true; io.unobserve(this.el); clearTimeout(this.killT); this.box?.destroy(); this.box = null; }
  }

  // ---------- Modo simple: tarjeta con lo esencial ----------
  class Card {
    constructor(tab, cfg) {
      this.tab = tab; this.cfg = cfg; this.visible = false;
      this.ttl = h('div', { class: 'sc-name' }); this.sym = h('div', { class: 'sc-sym' }); this.sess = h('span', { class: 'sc-sess' });
      this.price = h('div', { class: 'sc-price' }, '–'); this.chg = h('div', { class: 'sc-chg' });
      this.cv = h('canvas', { class: 'sc-spark' });
      this.lo = h('b'); this.hi = h('b'); this.dot = h('i'); this.ext = h('div', { class: 'sc-ext' });
      this.el = h('div', { class: 'scard', onclick: () => A.openDetail(this.cfg.s) },
        h('div', { class: 'sc-top' }, h('div', { class: 'grow ellipsis' }, this.ttl, this.sym), this.sess),
        h('div', { class: 'sc-mid' }, h('div', null, this.price, this.chg), this.cv),
        h('div', { class: 'sc-range' }, h('span', null, 'Mín'), this.lo, h('div', { class: 'sc-bar' }, this.dot), this.hi, h('span', null, 'Máx')),
        this.ext);
      A.longPress(this.el, () => itemMenu(this));
      this.el._item = this;
      this.symbolChanged();
    }
    change() { changeSymbol(this); }
    symbolChanged() { this.ttl.textContent = A.nameOf(this.cfg.s); this.sym.textContent = this.cfg.s.replace(/^\^/, ''); this.paint(); if (this.visible) A.refreshNow(); }
    setVisible(v) {
      this.visible = v; if (!v) return;
      this.paint();
      if (A.quotes[this.cfg.s]?.price == null) needData(); // entra en pantalla sin datos: pedirlos ya
    }
    paint() {
      const q = A.quotes[this.cfg.s];
      this.ttl.textContent = A.nameOf(this.cfg.s);
      if (!q || q.price == null) { this.price.textContent = '–'; return; }
      const p = A.pct(q), ch = q.price - q.prev, dir = p > 0 ? 'up' : p < 0 ? 'down' : '';
      this.price.textContent = A.fmt(q.price);
      this.chg.className = 'sc-chg ' + dir;
      this.chg.textContent = `${p > 0 ? '▲' : p < 0 ? '▼' : '■'} ${A.fmtPct(p)}  ${A.fmtChg(ch)}`;
      const s = A.session(q);
      this.sess.textContent = A.sessionText(s); this.sess.className = 'sc-sess ' + s.phase;
      const cl = (q.closes || []).filter(v => v != null);
      const lo = q.dayLow ?? (cl.length ? Math.min(...cl) : null), hi = q.dayHigh ?? (cl.length ? Math.max(...cl) : null);
      this.lo.textContent = A.fmt(lo); this.hi.textContent = A.fmt(hi);
      this.dot.style.left = (hi > lo ? Math.max(0, Math.min(100, (q.price - lo) / (hi - lo) * 100)) : 50) + '%';
      const e = A.extEl(q);
      this.ext.replaceChildren(...(e ? [e] : [])); this.ext.hidden = !e;
      if (this.el.isConnected) A.spark(this.cv, q.closes, q.prev);
    }
    destroy() { io.unobserve(this.el); }
  }

  // ---------- Páginas (se construyen la actual y sus vecinas) ----------
  function buildPage(pg, t) {
    pg.items = [];
    pg.grid.className = 'grid ' + (simple() ? 'simple' : 'normal') + ' c' + t.cols;
    pg.grid.style.setProperty('--cols', t.cols);
    const kids = t.panels.map(cfg => { const it = simple() ? new Card(t, cfg) : new Panel(t, cfg); pg.items.push(it); return it.el; });
    if (t.panels.length < A.MAX_PANELS) kids.push(h('button', { class: 'add-tile', onclick: () => addPanel(t) }, A.icon('plus'), h('span', null, 'Añadir gráfico'), h('small', null, `${t.panels.length} / ${A.MAX_PANELS}`)));
    pg.grid.replaceChildren(...kids);
    // Observar después de maquetar: las filas tienen altura fija, así no "entran" todas a la vez
    requestAnimationFrame(() => pg.items?.forEach(it => io.observe(it.el)));
  }
  function dropPage(pg, t) {
    pg.items?.forEach(it => it.destroy()); pg.items = null;
    pg.grid.className = 'grid'; pg.grid.replaceChildren(h('div', { class: 'page-ph' }, t.name));
  }
  function ensurePages() {
    const cur = S().curTab;
    pages.forEach((pg, i) => {
      const want = Math.abs(i - cur) <= 1, t = S().tabs[i];
      if (want && !pg.items) buildPage(pg, t);
      else if (!want && pg.items) dropPage(pg, t);
    });
  }
  function rebuildCur() { const i = S().curTab, pg = pages[i]; if (!pg) return; const y = pg.el.scrollTop; dropPage(pg, S().tabs[i]); buildPage(pg, S().tabs[i]); pg.el.scrollTop = y; tabLabels(); }
  function rebuildAll() { pages.forEach((pg, i) => { if (pg.items) { dropPage(pg, S().tabs[i]); buildPage(pg, S().tabs[i]); } }); }
  function tabLabels() { A.$$('.tab:not(.add)', tabbar).forEach((b, i) => { const t = S().tabs[i]; if (t) b.replaceChildren(t.name, h('span', { class: 'tab-n' }, t.panels.length)); }); }

  function render() {
    pages.forEach(pg => pg.items?.forEach(it => it.destroy())); pages.length = 0;
    track.replaceChildren(); tabbar.replaceChildren(); dots.replaceChildren();
    S().tabs.forEach((t, i) => {
      const b = h('button', { class: 'tab', onclick: () => go(i) });
      A.longPress(b, () => tabMenu(i)); b.addEventListener('dblclick', () => tabMenu(i));
      tabbar.append(b); dots.append(h('i'));
      const grid = h('div', { class: 'grid' }), el = h('div', { class: 'page' }, grid);
      track.append(el); pages.push({ el, grid, items: null });
    });
    tabbar.append(h('button', { class: 'tab add', 'aria-label': 'Nueva pestaña', onclick: addTab }, A.icon('plus')));
    tabLabels();
    go(S().curTab, true);
  }
  function go(i, instant) {
    S().curTab = Math.max(0, Math.min(S().tabs.length - 1, i)); A.save();
    track.classList.toggle('drag', !!instant);
    track.style.transform = `translateX(${-S().curTab * 100}%)`;
    if (instant) requestAnimationFrame(() => requestAnimationFrame(() => track.classList.remove('drag')));
    A.$$('.tab', tabbar).forEach((b, k) => { b.classList.toggle('on', k === S().curTab); if (k === S().curTab) b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: instant ? 'auto' : 'smooth' }); });
    A.$$('i', dots).forEach((d, k) => d.classList.toggle('on', k === S().curTab));
    markTools();
    ensurePages();
    A.refreshNow?.();
  }
  function markTools() {
    const t = S().tabs[S().curTab];
    A.$$('button', colSeg).forEach(b => b.classList.toggle('on', +b.dataset.c === t.cols));
    simpleBtn.classList.toggle('on', simple());
  }
  function addPanel(t) {
    if (t.panels.length >= A.MAX_PANELS) return A.toast(`Máximo ${A.MAX_PANELS} gráficos por pestaña`);
    A.openSearch(s => { t.panels.push(A.defPanel(s)); A.save(); rebuildCur(); requestAnimationFrame(() => pages[S().curTab].el.scrollTo({ top: 1e9, behavior: 'smooth' })); }, 'Añadir gráfico');
  }
  function addTab() {
    S().tabs.push({ id: A.uid(), name: 'Pestaña ' + (S().tabs.length + 1), cols: 2, panels: ['^IXIC', '^GSPC'].map(A.defPanel) });
    S().curTab = S().tabs.length - 1; A.save(); render();
  }
  function tabMenu(i) {
    const t = S().tabs[i];
    A.menu(t.name, [
      { icon: 'edit', label: 'Renombrar', fn: async () => { const n = await A.promptSheet('Renombrar pestaña', t.name); if (n) { t.name = n; A.save(); tabLabels(); } } },
      t.panels.length < A.MAX_PANELS && { icon: 'plus', label: 'Añadir gráfico', fn: () => { go(i); addPanel(t); } },
      { icon: 'layers', label: 'Duplicar', fn: () => { S().tabs.splice(i + 1, 0, { ...JSON.parse(JSON.stringify(t)), id: A.uid(), name: t.name + ' (copia)' }); S().curTab = i + 1; A.save(); render(); } },
      t.panels.length > 1 && { icon: 'drag', label: 'Ordenar gráficos…', fn: () => orderPanels(t) },
      S().tabs.length > 1 && { icon: 'swap', label: 'Ordenar pestañas…', fn: orderTabs },
      S().tabs.length > 1 && { icon: 'trash', label: 'Eliminar pestaña', danger: true, fn: async () => {
        if (!await A.confirmSheet('Eliminar pestaña', `¿Eliminar «${t.name}»?`)) return;
        S().tabs.splice(i, 1); S().curTab = Math.min(S().curTab, S().tabs.length - 1); A.save(); render();
      } },
    ]);
  }

  // Abre un valor en Gráficos: si ya está en una pestaña va a ella; si no, lo añade a la pestaña actual (o crea una nueva si está llena).
  A.openInCharts = sym => {
    let i = S().tabs.findIndex(t => t.panels.some(p => p.s === sym));
    if (i < 0) {
      i = S().curTab; const t = S().tabs[i];
      if (t.panels.length < A.MAX_PANELS) t.panels.unshift(A.defPanel(sym));
      else { S().tabs.push({ id: A.uid(), name: A.nameOf(sym).slice(0, 18), cols: 1, panels: [A.defPanel(sym)] }); i = S().tabs.length - 1; }
      A.save(); if (root) render();
    }
    A.closeAllSheets?.(); A.showView('charts'); if (root) go(i);
  };
  // Abre una carpeta como pestaña de gráficos (hasta 50 valores).
  A.openFolderAsTab = f => {
    if (!f.items.length) return A.toast('La carpeta está vacía');
    const syms = f.items.slice(0, A.MAX_PANELS);
    let i = S().tabs.findIndex(t => t.folder === f.id);
    const tab = { id: A.uid(), folder: f.id, name: `${f.icon} ${f.name}`, cols: syms.length === 1 ? 1 : 2, panels: syms.map(A.defPanel) };
    if (i >= 0) S().tabs[i] = tab; else { S().tabs.push(tab); i = S().tabs.length - 1; }
    S().curTab = i; A.save(); render(); A.showView('charts');
    if (f.items.length > A.MAX_PANELS) A.toast(`Mostrando los ${A.MAX_PANELS} primeros valores`);
  };

  // ---------- Gesto de deslizar entre pestañas ----------
  let swipedAt = 0;
  function swipe() {
    // Un deslizamiento horizontal sobre una tarjeta no debe abrir su ficha al soltar
    root.addEventListener('click', e => { if (Date.now() - swipedAt < 350) { e.stopPropagation(); e.preventDefault(); } }, true);
    let sx = 0, sy = 0, dx = 0, active = false, locked = null, pid = null;
    root.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' || e.target.closest('.p-chart, .seg.scroll, #tabbar, .drag-handle')) return;
      pid = e.pointerId; sx = e.clientX; sy = e.clientY; dx = 0; active = true; locked = null;
    });
    root.addEventListener('pointermove', e => {
      if (!active || e.pointerId !== pid) return;
      dx = e.clientX - sx; const dy = e.clientY - sy;
      if (locked == null && Math.hypot(dx, dy) > 10) locked = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y';
      if (locked !== 'x') return;
      const edge = (S().curTab === 0 && dx > 0) || (S().curTab === S().tabs.length - 1 && dx < 0) ? .3 : 1;
      track.classList.add('drag'); track.style.transform = `translateX(calc(${-S().curTab * 100}% + ${dx * edge}px))`;
    });
    const end = e => {
      if (!active || e.pointerId !== pid) return; active = false; track.classList.remove('drag');
      if (locked !== 'x') return;
      swipedAt = Date.now();
      const th = Math.min(90, innerWidth / 5);
      go(S().curTab + (dx < -th ? 1 : dx > th ? -1 : 0));
    };
    root.addEventListener('pointerup', end); root.addEventListener('pointercancel', end);
  }

  const V = A.views = A.views || {};
  V.charts = {
    mount(el) {
      root = el;
      tabbar = h('div', { id: 'tabbar', class: 'tabs' });
      colSeg = h('div', { class: 'seg' });
      [[1, 'grid1'], [2, 'grid2'], [3, 'grid3']].forEach(([c, ic]) => colSeg.append(h('button', { 'data-c': c, 'aria-label': c + ' columnas', title: c + (c > 1 ? ' columnas' : ' columna'),
        onclick: () => { S().tabs[S().curTab].cols = c; A.save(); markTools(); rebuildCur(); } }, A.icon(ic))));
      simpleBtn = h('button', { class: 'simple-toggle', title: 'Modo simple', onclick: () => { S().settings.simple = !simple(); A.save(); A.emit('settings'); } }, A.icon('simple'), h('span', null, 'Simple'));
      track = h('div', { class: 'track' }); dots = h('div', { class: 'dots swipe-zone' });
      const orderBtn = h('button', { class: 'icon-btn', 'aria-label': 'Ordenar gráficos', title: 'Ordenar gráficos', onclick: () => { const t = S().tabs[S().curTab]; t.panels.length > 1 ? orderPanels(t) : A.toast('Añade más gráficos para poder ordenarlos'); } }, A.icon('drag'));
      el.append(h('header', { class: 'topbar tabs-bar' }, tabbar, h('div', { class: 'row gap center tools' }, orderBtn, simpleBtn, colSeg)), h('div', { class: 'pages' }, track), dots);
      swipe(); render();
      let wasSimple = simple();
      A.on('settings', () => { if (simple() !== wasSimple) { wasSimple = simple(); markTools(); rebuildAll(); } });
      A.on('quotes', () => { if (!simple()) return; const pg = pages[S().curTab]; pg?.items?.forEach(it => it.visible && it.paint()); });
      A.on('theme', () => { if (simple()) pages.forEach(pg => pg.items?.forEach(it => it.visible && it.paint())); });
      A.on('folders', () => pages.forEach(pg => pg.items?.forEach(it => it.star?.classList.toggle('on', A.isFav(it.cfg.s)))));
    },
    // Modo simple: precios por lotes (spark) de las tarjetas visibles
    symbols() { if (!simple()) return []; const pg = pages[S().curTab]; return (pg?.items || []).filter(it => it.visible).map(it => it.cfg.s); },
    refresh() { if (simple()) return; const pg = pages[S().curTab]; return Promise.all((pg?.items || []).filter(it => it.visible).map(it => it.load(false))); },
    prev() { if (S().curTab > 0) { go(S().curTab - 1); return true; } return false; },
    next() { go(S().curTab + 1); },
  };
})();
