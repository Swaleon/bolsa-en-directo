/* Arranque: navegación, bucle de refresco, botón atrás y teclado. */
(() => {
  const A = App, V = A.views;
  A.applyTheme();
  A.hydrateIcons(A.$('#nav'));
  A.closeAllSheets = () => { while (A.closeTopSheet()); };

  for (const k in V) V[k].mount(A.$('#view-' + k));

  // ---------- Navegación ----------
  A.showView = name => {
    if (!V[name]) name = 'markets';
    if (name === 'settings' && A.currentView && A.currentView !== 'settings') A.prevView = A.currentView; // «volver» desde Ajustes
    A.currentView = name; A.state.view = name; A.save();
    A.$$('.view').forEach(v => v.classList.toggle('on', v.id === 'view-' + name));
    A.$$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.view === name));
    if (name !== 'charts') requestAnimationFrame(A.paintRows); // los canvas ocultos no tienen tamaño
    V[name].show?.();
    A.refreshNow();
  };
  A.$$('#nav button').forEach(b => b.addEventListener('click', () => A.showView(b.dataset.view)));

  // Botón atrás de Android (lo llama MainActivity): true = gestionado
  A.onBack = () => {
    if (A.closeTopSheet()) return true;
    if (A.currentView === 'settings') { A.showView(A.prevView || 'markets'); return true; }
    if (A.currentView !== 'markets') { A.showView('markets'); return true; }
    return false;
  };
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { A.closeTopSheet(); return; }
    if (A.sheetOpen() || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    if (A.currentView === 'charts' && e.key === 'ArrowRight') V.charts.next();
    if (A.currentView === 'charts' && e.key === 'ArrowLeft') V.charts.prev();
    if (e.key === '/' || (e.ctrlKey && e.key === 'k')) { e.preventDefault(); A.openSearch(); }
  });

  // ---------- Aviso de red ----------
  const banner = A.h('div', { class: 'net-banner', hidden: true });
  document.body.append(banner);
  const net = () => { banner.hidden = !A.net.paused; banner.textContent = '⏸ Yahoo limita las peticiones: actualizando más despacio…'; };
  A.on('net', net);
  addEventListener('offline', () => { banner.hidden = false; banner.textContent = '📡 Sin conexión'; });
  addEventListener('online', () => { net(); A.refreshNow(); });

  // ---------- Bucle de refresco: solo lo visible ----------
  let timer, running = false;
  async function tick() {
    clearTimeout(timer);
    if (!document.hidden && !running) {
      running = true;
      try {
        const syms = new Set(A.state.alerts.filter(a => a.on).map(a => a.s));
        const v = V[A.currentView];
        const vs = v?.symbols ? v.symbols() : [];
        vs.forEach(s => syms.add(s));
        const jobs = [];
        if (syms.size) jobs.push(A.sparkFetch([...syms]));
        if (vs.length) jobs.push(A.extFetch(vs)); // pre/post-market de acciones de EE. UU. visibles
        if (A.currentView === 'charts') jobs.push(V.charts.refresh());
        A.refreshers.forEach(r => jobs.push(r.refresh()));
        await Promise.allSettled(jobs);
        A.checkAlerts();
      } finally { running = false; }
    }
    timer = setTimeout(tick, A.state.settings.refresh * 1000 * A.net.backoff);
  }
  A.refreshNow = () => { clearTimeout(timer); timer = setTimeout(tick, 50); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) A.refreshNow(); });
  A.on('settings', () => A.refreshNow());

  // Depuración (captura de pantalla desde Electron)
  A.debugView = spec => {
    const [view, extra] = spec.split(':');
    if (extra === 'simple') { A.state.settings.simple = true; A.emit('settings'); }
    if (extra === 'aapl') setTimeout(() => A.openDetail('AAPL'), 50);
    setTimeout(() => console.warn('[debug] peticiones=' + A.net.calls + ' tabs=' + A.state.tabs.map(t => t.name + ':' + t.panels.length + '/c' + t.cols).join(',') +
      ' carpetas=' + A.state.folders.map(f => f.name + ':' + f.items.length).join(',') + ' alertas=' + A.state.alerts.length + ' v=' + A.state.v), 6500);
    A.showView(view);
    if (extra === 'detail') A.openDetail('^IXIC');
    if (extra === 'search') A.openSearch();
    if (extra === 'light' || extra === 'dark') { A.state.settings.theme = extra; A.applyTheme(); }
    if (extra === 'menu') A.symbolMenu('AAPL');
    if (extra === 'pos') setTimeout(() => V.invest.openFirst?.(), 1800);
    if (extra === 'addtx') setTimeout(() => V.invest.debugAdd?.(), 300);
    if (extra === 'folder') A.editFolder(null);
    if (extra === 'drag') setTimeout(dragTest, 2500);
    if (extra === 'txtest') setTimeout(txTest, 300);
    if (extra === 'extras') setTimeout(extrasTest, 300);
    if (extra === 'plantest') setTimeout(planTest, 300);
    if (extra === 'expview') setTimeout(async () => { A.state.plans = [{ id: 'p1', pf: 'exp', s: 'AAPL', name: 'Apple', mode: 'amount', value: 100, freq: 'monthly', start: '2025-01-15', last: null, broker: 'none', active: true, notify: true }];
      A.state.alerts.push({ id: 'c', s: 'NVDA', type: 'day', op: '<', pct: 3, on: true }, { id: 'd', s: 'BTC-USD', type: 'from', op: '<', pct: 10, ref: 95000, on: true }, { id: 'e', s: 'AAPL', type: 'avg', op: '>', pct: 50, pf: 'auto', on: true });
      await A.plansRun(); A.state.invest.seg = 'exp'; A.showView('invest'); }, 300);
    if (extra === 'alertsfull') setTimeout(() => { A.state.alerts.push({ id: 'c', s: 'NVDA', type: 'day', op: '<', pct: 3, on: true }, { id: 'd', s: 'BTC-USD', type: 'from', op: '<', pct: 10, ref: 95000, on: true }, { id: 'e', s: 'AAPL', type: 'avg', op: '>', pct: 50, pf: 'auto', on: true }); A.emit('alerts'); A.refreshNow(); }, 300);
    if (extra === 'planform') setTimeout(() => A.openPlan({ pf: 'exp', s: 'VWCE.DE' }), 500);
    if (extra === 'searchenter') setTimeout(() => { A.openSearch(sym => console.warn('[s] elegido=' + sym)); const i = A.$('.sheet input.input'); i.value = 'apple'; i.dispatchEvent(new Event('input')); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); }, 400);
    if (extra === 'exppos' || extra === 'expposdown' || extra === 'buymore') setTimeout(async () => {
      A.state.plans = [{ id: 'p1', pf: 'exp', s: 'AAPL', name: 'Apple', mode: 'amount', value: 100, freq: 'monthly', start: '2025-01-15', last: null, broker: 'none', active: true }];
      await A.plansRun(); A.state.invest.seg = 'exp'; A.showView('invest'); await new Promise(r => setTimeout(r, 1800));
      V.invest.openFirst('AAPL');
      if (extra === 'buymore') setTimeout(() => { const b = [...A.$$('.sheet button')].find(x => /Comprar más/.test(x.textContent)); b && b.click(); }, 2500);
      if (extra === 'expposdown') setTimeout(() => { const sc = A.$('.sheet .detail-scroll'); if (sc) sc.scrollTop = 520; }, 1500);
    }, 300);
    if (extra === 'alertform') setTimeout(async () => { await A.openAlert('AAPL', { type: 'day' }); const i = A.$('.sheet input.input'); i.value = '3'; i.dispatchEvent(new Event('input')); }, 400);
    if (extra === 'usd') { const p = A.state.portfolios.find(x => x.id === 'real'); p.cur = 'USD'; p.name = 'Broker USA'; }
  };

  // Prueba del arrastre con eventos de puntero sintéticos (solo depuración)
  async function dragTest() {
    const log = m => console.warn('[drag] ' + m), wait = ms => new Promise(r => setTimeout(r, ms));
    const f = A.fav(), before = [...f.items], handles = A.$$('#view-lists .drag-handle');
    log('antes=' + before.join(',') + ' asas=' + handles.length);
    const ev = (t, y, tgt) => tgt.dispatchEvent(new PointerEvent(t, { pointerId: 7, pointerType: 'touch', bubbles: true, cancelable: true, clientX: 300, clientY: y }));
    const h0 = handles[0], r0 = h0.getBoundingClientRect(), rowH = h0.closest('.row-item').getBoundingClientRect().height;
    let y = r0.top + r0.height / 2; ev('pointerdown', y, h0);
    log('dragging=' + A.dragging);
    for (let i = 1; i <= 12; i++) { ev('pointermove', y + i * rowH * 0.25, h0); await wait(16); }
    log('en DOM mientras arrastra=' + A.$$('#view-lists .row-item .ttl').map(e => e.textContent).join(','));
    ev('pointerup', y + 3 * rowH * 0.25 * 4, h0); await wait(100);
    log('despues=' + f.items.join(',') + ' dragging=' + A.dragging + ' sort=' + (f.sort || 'manual'));
    // arrastre hacia arriba: el ultimo pasa al principio
    const hs = A.$$('#view-lists .drag-handle'), hl = hs[hs.length - 1], rl = hl.getBoundingClientRect(); y = rl.top + rl.height / 2; ev('pointerdown', y, hl);
    let removed = 0; const dragged = hl.closest('.row-item'), mo = new MutationObserver(ms => ms.forEach(m => m.removedNodes.forEach(n => { if (n === dragged) removed++; })));
    mo.observe(dragged.parentElement, { childList: true }); setTimeout(() => { mo.disconnect(); log('veces que el elemento arrastrado salió del DOM=' + removed); }, 1000);
    for (let i = 1; i <= 16; i++) { ev('pointermove', y - i * rowH * 0.25, hl); await wait(16); }
    ev('pointerup', y - 4 * rowH, hl); await wait(100);
    log('final=' + f.items.join(',') + ' dragging-class=' + A.$$('.dragging').length + ' estilos=' + A.$$('#view-lists .row-item').map(e => e.className.replace('row-item quote ', '') + (e.style.transform ? ' T' : '')).join(' | '));
  }

  // Prueba del formulario de operaciones rellenando campos y pulsando Guardar (solo depuración)
  async function txTest() {
    const log = m => console.warn('[tx] ' + m), wait = ms => new Promise(r => setTimeout(r, ms));
    const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
    const n0 = A.state.tx.length; V.invest.debugAdd(); await wait(2300);
    const sheet = A.$$('.sheet')[0], ins = A.$$('input.input', sheet);
    log('campos=' + ins.length + ' precio=' + ins.find(i => i.placeholder === '0,00')?.value);
    const qty = ins.find(i => i.placeholder === '0'); set(qty, '2,5'); await wait(100);
    const save = () => A.$$('button.primary', sheet).find(b => /Guardar/.test(b.textContent));
    log('importe=' + ins.filter(i => i.placeholder === '0,00')[1]?.value + ' resumen=' + A.$('.tx-sum', sheet)?.textContent);
    set(qty, '0'); save().click(); await wait(100); log('error sin cantidad=' + A.$('.form-err', sheet)?.textContent);
    set(qty, '2,5'); save().click(); await wait(400);
    const t = A.state.tx[A.state.tx.length - 1];
    log('guardada=' + (A.state.tx.length === n0 + 1) + ' qty=' + t.qty + ' precio=' + t.price + ' fecha=' + t.date + ' moneda=' + t.cur + ' fee=' + t.fee);
    // venta mayor a lo que tenía
    V.invest.debugAdd(); await wait(2300);
    const s2 = A.$$('.sheet')[0], i2 = A.$$('input.input', s2);
    A.$$('.seg button', s2).find(b => b.textContent === 'Venta').click(); set(i2.find(i => i.placeholder === '0'), '9999');
    A.$$('button.primary', s2).find(b => /Guardar/.test(b.textContent)).click(); await wait(200);
    log('venta excesiva=' + A.$('.form-err', s2)?.textContent);
  }

  async function extrasTest() {
    const log = m => console.warn('[x] ' + m);
    const r = A.holdingExtras('AAPL', [], false, undefined, { pf: 'real' }), e = A.holdingExtras('AAPL', [], false, undefined, { pf: 'exp' }), au = A.holdingExtras('AAPL', [], false);
    log('AAPL medio real=' + r.lines[0].price + ' exp=' + e.lines[0].price + ' auto(real)=' + au.lines[0].price);
    const d = await A.history('VOD.L', '2024-01-01'), ex = A.holdingExtras('VOD.L', d.bars, true, undefined, { pf: 'real', scale: 1 });
    log('VOD.L moneda=' + d.cur + ' linea=' + ex.lines[0].price + ' ultimo cierre=' + d.bars[d.bars.length - 1].close + ' marcadores=' + ex.markers.length);
  }

  async function planTest() {
    const log = m => console.warn('[plan] ' + m), S = A.state, n = () => S.tx.filter(t => t.plan === 'p1').length;
    log('migración: carteras=' + S.portfolios.map(p => p.id + ':' + p.cur).join(',') + ' curFolder=' + S.curFolder + ' vista=' + A.currentView + ' tipos=' + S.alerts.map(x => x.type).join(','));
    S.plans = [{ id: 'p1', pf: 'exp', s: 'AAPL', name: 'Apple', mode: 'amount', value: 100, freq: 'monthly', start: '2025-01-15', end: null, last: null, broker: 'none', feeIn: false, notify: true, active: true }];
    const [x, y] = await Promise.all([A.plansRun(), A.plansRun()]);
    log('ejecuciones simultáneas: ' + x + ' y ' + y + ' → compras del plan=' + n() + ' last=' + S.plans[0].last);
    const z = await A.plansRun(); log('segunda ejecución añade=' + z + ' total=' + n());
    const t = S.tx.filter(t => t.plan === 'p1')[0]; log('primera compra: fecha=' + t.date + ' precio=' + t.price + ' qty=' + t.qty + ' cur=' + t.cur + ' feeCur=' + t.feeCur);
    log('nativo alertas=' + JSON.stringify(A.alertNative()));
  }

  A.showView(A.state.view || 'markets');
})();
