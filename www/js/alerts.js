/* Alertas: por precio o por porcentaje (del día, desde que se crea, sobre tu precio medio), formulario y pestaña propia. */
(() => {
  const A = App, h = A.h, S = () => A.state, P = PCalc;
  const TYPES = {
    price: { ico: '💲', name: 'Precio', long: 'Precio concreto' },
    day: { ico: '📊', name: '% hoy', long: 'Variación del día' },
    from: { ico: '↕️', name: '% desde ya', long: 'Desde el precio actual' },
    avg: { ico: '💼', name: '% mi compra', long: 'Sobre tu precio medio' },
  };
  A.ALERT_TYPES = TYPES;
  const pfName = id => id === 'auto' || !id ? 'tus carteras reales' : (S().portfolios.find(p => p.id === id)?.name || 'cartera');
  const avgFor = a => a.type === 'avg' ? A.holdingAvg?.(a.s, a.pf || 'auto')?.avg : null;

  // Estado de una alerta con la última cotización conocida
  A.alertState = a => P.evalAlert(a, A.quotes[a.s] || {}, avgFor(a));
  // Descripción en lenguaje natural
  A.alertDesc = a => {
    const up = a.op !== '<', t = a.type || 'price', st = A.alertState(a);
    if (t === 'price') return `${up ? 'Sube por encima de' : 'Baja por debajo de'} ${A.fmt(a.price)}`;
    if (t === 'day') return `${up ? 'Sube' : 'Baja'} un ${A.fmt(a.pct, 2)} % o más en el día`;
    if (t === 'from') return `${up ? 'Sube' : 'Baja'} un ${A.fmt(a.pct, 2)} % desde ${A.fmt(a.ref)}` + (st.target != null ? ` (${A.fmt(st.target)})` : '');
    return `${up ? 'Ganas' : 'Pierdes'} un ${A.fmt(a.pct, 2)} % sobre tu precio medio en ${pfName(a.pf)}` + (st.target != null ? ` (${A.fmt(st.target)})` : '');
  };
  // Para la tarea nativa: todo se reduce a precio objetivo, salvo «% del día»
  A.alertNative = () => S().alerts.filter(a => a.on).map(a => {
    const base = { id: a.id, s: a.s, op: a.op, name: A.nameOf(a.s) };
    if (a.type === 'day') return { ...base, kind: 'day', pct: a.pct };
    const t = A.alertState(a).target; return t == null ? null : { ...base, kind: 'price', price: t };
  }).filter(Boolean);

  // Comprobación con la app abierta (también al recibir cotizaciones)
  A.checkAlerts = () => {
    let changed = false;
    for (const a of S().alerts) {
      if (!a.on) continue;
      const r = A.alertState(a); if (!r.hit) continue;
      a.on = false; a.hit = Date.now(); a.hitPrice = A.quotes[a.s]?.price; changed = true;
      A.toast('🔔 ' + A.nameOf(a.s) + ': ' + A.alertDesc(a).toLowerCase() + ` · ahora ${A.fmt(a.hitPrice)}`, 'alert');
      navigator.vibrate?.([120, 60, 120]);
    }
    if (changed) { A.save(); A.emit('alerts'); }
  };

  // ======================= Formulario =======================
  A.openAlert = async (sym, o = {}) => {
    const edit = o.edit, e = edit || {};
    const holds = !!A.holdingAvg?.(sym, 'auto');
    const st = { type: e.type || o.type || 'price', op: e.op || '>', pf: e.pf || o.pf || 'auto', opTouched: !!edit };
    if (st.type === 'avg' && !holds && !edit) st.type = 'price';
    const priceEl = h('b'), dayEl = h('span');
    const typeSeg = h('div', { class: 'seg full wrap-seg' }), dirSeg = h('div', { class: 'seg full' });
    const inp = h('input', { class: 'input', inputmode: 'decimal', autocomplete: 'off' });
    const lbl = h('span'), hint = h('div', { class: 'tx-sum' }), err = h('div', { class: 'form-err', hidden: true }), pfRow = h('div');
    const list = h('div', { class: 'list' });
    const q = () => A.quotes[sym] || {};
    if (edit) inp.value = String(e.type === 'price' ? +(+e.price).toPrecision(8) : e.pct).replace('.', ',');

    const drawHead = () => {
      const qq = q(), p = A.pct(qq);
      priceEl.textContent = qq.price != null ? A.fmt(qq.price) : 'cargando…';
      dayEl.textContent = p != null ? ` · hoy ${A.fmtPct(p)}` : ''; dayEl.className = p > 0 ? 'up' : p < 0 ? 'down' : '';
    };
    const draw = () => {
      typeSeg.replaceChildren(...Object.entries(TYPES).filter(([k]) => k !== 'avg' || holds || st.type === 'avg').map(([k, t]) => h('button', { class: st.type === k ? 'on' : '', onclick: () => { st.type = k; inp.value = ''; draw(); } }, t.ico + ' ' + t.name)));
      const pctT = st.type !== 'price';
      dirSeg.replaceChildren(...[['>', pctT ? (st.type === 'avg' ? '▲ Ganancia' : '▲ Sube') : '▲ Por encima'], ['<', pctT ? (st.type === 'avg' ? '▼ Pérdida' : '▼ Baja') : '▼ Por debajo']]
        .map(([v, l]) => h('button', { class: st.op === v ? 'on' : '', onclick: () => { st.op = v; st.opTouched = true; draw(); } }, l)));
      lbl.textContent = pctT ? 'Porcentaje (%)' : 'Precio objetivo';
      inp.placeholder = pctT ? '5' : (q().price != null ? A.fmt(q().price) : '0,00');
      // Cartera sobre la que se mide el precio medio
      if (st.type === 'avg') {
        const own = [...new Set(S().tx.filter(t => t.s === sym).map(t => t.pf))].filter(id => S().portfolios.some(p => p.id === id));
        pfRow.replaceChildren(h('div', { class: 'field-label' }, 'Precio medio de'), h('div', { class: 'pills wrap' },
          ...[['auto', 'Mis carteras reales'], ...own.map(id => [id, pfName(id)])].map(([id, l]) => h('button', { class: 'pill' + (st.pf === id ? ' on' : ''), onclick: () => { st.pf = id; draw(); } }, l))));
      } else pfRow.replaceChildren();
      upd();
    };
    const build = () => {
      const v = P.parseNum(inp.value), a = { type: st.type, op: st.op, pf: st.type === 'avg' ? st.pf : undefined, s: sym };
      if (st.type === 'price') a.price = v; else a.pct = Math.abs(v);
      if (st.type === 'from') a.ref = edit?.type === 'from' ? edit.ref : q().price;
      if (st.type === 'avg') a.div = A.priceDiv(sym) || (/\.L$/.test(sym) ? 100 : 1); // cotización en peniques vs precio medio en libras
      return { a, v };
    };
    function upd() {
      const { a, v } = build(), qq = q();
      if (st.type === 'price' && !st.opTouched && isFinite(v) && qq.price != null) { const want = v >= qq.price ? '>' : '<'; if (want !== st.op) { st.op = want; return draw(); } }
      if (!isFinite(v) || v <= 0) { hint.replaceChildren(h('span', null, 'Escribe ' + (st.type === 'price' ? 'un precio' : 'un porcentaje'))); return; }
      if (st.type === 'avg' && !A.holdingAvg(sym, st.pf)) { hint.replaceChildren(h('span', null, 'No tienes este valor en esa cartera')); return; }
      const r = P.evalAlert(a, qq, avgFor(a));
      hint.replaceChildren(h('span', null, 'Avisará cuando'), h('b', null, A.alertDesc(a).replace(/^./, c => c.toLowerCase())),
        r.target != null && st.type !== 'day' ? h('small', null, `Precio objetivo: ${A.fmt(r.target)}` + (qq.price != null ? ` · ahora ${A.fmt(qq.price)} (${A.fmtPct((r.target - qq.price) / qq.price * 100)} de distancia)` : '')) : null,
        st.type === 'day' && r.pctNow != null ? h('small', null, `Hoy va ${A.fmtPct(r.pctNow)}`) : null,
        r.hit ? h('small', { class: 'warn' }, '⚠ Ya se cumple ahora mismo: avisará en la próxima comprobación.') : null);
    }
    inp.addEventListener('input', upd);
    const save = () => {
      const { a, v } = build(), bad = m => { err.textContent = m; err.hidden = false; };
      if (!isFinite(v) || v <= 0) return bad(st.type === 'price' ? 'Escribe un precio válido.' : 'Escribe un porcentaje mayor que 0.');
      if (st.type !== 'price' && v >= 1000) return bad('El porcentaje es demasiado grande.');
      if (st.type === 'from' && a.ref == null) return bad('Aún no hay precio actual: espera un momento y vuelve a intentarlo.');
      if (st.type === 'avg' && !A.holdingAvg(sym, st.pf)) return bad('No tienes este valor en esa cartera.');
      const alert = { ...(edit || {}), ...a, id: edit?.id || A.uid(), on: true, created: edit?.created || Date.now() };
      delete alert.hit; delete alert.hitPrice;
      if (alert.type !== 'price') delete alert.price; if (alert.type === 'price') { delete alert.pct; delete alert.ref; }
      S().alerts = [...S().alerts.filter(x => x.id !== alert.id), alert];
      A.save(); A.emit('alerts'); A.toast(edit ? 'Alerta actualizada' : '🔔 Alerta creada'); sheet.close();
      if (!edit) A.notify?.offer();
    };
    const drawList = () => {
      const mine = S().alerts.filter(a => a.s === sym && a.id !== e.id);
      list.replaceChildren(...(mine.length ? [h('div', { class: 'section-label' }, 'Otras alertas de este valor')] : []), ...mine.map(a => h('div', { class: 'row-item', onclick: () => { sheet.close(); A.openAlert(sym, { edit: a }); } },
        h('span', { class: 'alert-ico' + (a.on ? ' on' : '') }, TYPES[a.type || 'price'].ico), h('div', { class: 'grow ellipsis' }, h('div', { class: 'ttl' }, A.alertDesc(a)), h('div', { class: 'sub' }, a.on ? 'Activa' : 'Cumplida'))
      )));
    };
    const sheet = A.openSheet({ title: (edit ? 'Editar alerta · ' : 'Alerta · ') + A.nameOf(sym), cls: 'tall', body: h('div', { class: 'col' },
      h('div', { class: 'pad col tx-form' },
        h('div', { class: 'muted small' }, 'Precio actual: ', priceEl, dayEl),
        h('div', null, h('div', { class: 'field-label' }, 'Tipo de alerta'), typeSeg), pfRow,
        h('div', null, h('div', { class: 'field-label' }, 'Cuando'), dirSeg),
        h('div', null, h('div', { class: 'field-label' }, lbl), inp),
        hint, err,
        h('div', { class: 'hint left' }, 'Avisos: ' + (A.notify?.hint() || '')),
        h('div', { class: 'row gap' }, edit ? h('button', { class: 'btn danger', onclick: () => { S().alerts = S().alerts.filter(x => x.id !== e.id); A.save(); A.emit('alerts'); sheet.close(); A.toast('Alerta borrada'); } }, A.icon('trash')) : null,
          h('button', { class: 'btn primary grow', onclick: save }, A.icon('bell'), edit ? 'Guardar alerta' : 'Crear alerta'))), list) });
    drawHead(); draw(); drawList();
    setTimeout(() => !edit && inp.focus(), 250);
    // Precio actual (y moneda, para «sobre tu compra» en peniques)
    try { await A.sparkFetch([sym]); } catch {}
    if (holds) A.history(sym, P.addDays(A.todayKey(), -10)).catch(() => {});
    if (!sheet.closed) { drawHead(); upd(); }
  };

  // ======================= Pestaña Alertas =======================
  let body, filterSeg, subEl, notifEl;
  const filter = () => S().alertFilter || 'on';
  function rowFor(a) {
    const t = TYPES[a.type || 'price'], st = A.alertState(a), q = A.quotes[a.s];
    let right;
    if (!a.on) right = h('button', { class: 'btn sm', onclick: e => { e.stopPropagation(); reactivate(a); } }, 'Reactivar');
    else {
      const sw = h('input', { type: 'checkbox', class: 'switch', checked: true, 'aria-label': 'Activa', onclick: e => e.stopPropagation(),
        onchange: () => { a.on = false; a.paused = true; A.save(); A.emit('alerts'); A.toast('Alerta en pausa'); } });
      right = sw;
    }
    let sub;
    if (!a.on) sub = a.paused ? '⏸ En pausa' : `✓ Se cumplió el ${new Date(a.hit || Date.now()).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}` + (a.hitPrice != null ? ` a ${A.fmt(a.hitPrice)}` : '');
    else if (a.type === 'day') sub = st.pctNow != null ? `Hoy va ${A.fmtPct(st.pctNow)} · ahora ${A.fmt(q?.price)}` : 'Esperando cotización…';
    else sub = q?.price != null && st.target != null ? `Ahora ${A.fmt(q.price)} · a ${A.fmt(Math.abs((st.target - q.price) / q.price * 100), 2)} % del objetivo` : 'Esperando cotización…';
    const row = h('div', { class: 'row-item alert-row' + (a.on ? '' : ' off'), onclick: () => A.openAlert(a.s, { edit: a }) },
      h('span', { class: 'alert-ico' + (a.on ? ' on' : '') }, t.ico),
      h('div', { class: 'grow ellipsis' }, h('div', { class: 'ttl' }, A.nameOf(a.s), h('span', { class: 'type-tag' }, t.name)), h('div', { class: 'sub2' }, A.alertDesc(a)), h('div', { class: 'sub' }, sub)), right);
    A.longPress(row, () => A.menu(A.nameOf(a.s), [
      { icon: 'edit', label: 'Editar alerta', fn: () => A.openAlert(a.s, { edit: a }) },
      { icon: 'chart', label: 'Ver ficha del valor', fn: () => A.openDetail(a.s) },
      { icon: 'trash', label: 'Borrar alerta', danger: true, fn: () => { S().alerts = S().alerts.filter(x => x !== a); A.save(); A.emit('alerts'); } }]));
    return row;
  }
  function reactivate(a) {
    a.on = true; delete a.hit; delete a.hitPrice; delete a.paused;
    if (a.type === 'from' && A.quotes[a.s]?.price != null) { a.ref = A.quotes[a.s].price; A.toast('Reactivada: el % se mide desde el precio actual'); } else A.toast('Alerta reactivada');
    A.save(); A.emit('alerts');
  }
  // Más cerca de cumplirse primero
  const closeness = a => { const st = A.alertState(a), q = A.quotes[a.s]; if (a.type === 'day') return st.pctNow != null ? Math.max(0, a.pct - Math.abs(st.pctNow)) : 1e9; return q?.price && st.target ? Math.abs((st.target - q.price) / q.price) * 100 : 1e9; };
  function draw() {
    if (!body) return;
    const all = S().alerts, on = all.filter(a => a.on), off = all.filter(a => !a.on), f = filter();
    subEl.textContent = `${on.length} activa${on.length === 1 ? '' : 's'} · ${A.notify?.hint() || ''}`;
    A.$$('button', filterSeg).forEach(b => b.classList.toggle('on', b.dataset.f === f));
    A.$$('button', filterSeg).forEach(b => { const n = b.dataset.f === 'on' ? on.length : b.dataset.f === 'off' ? off.length : all.length; b.querySelector('.n').textContent = n; });
    notifEl.replaceChildren(...(A.notify?.available() && !A.notify.on() && on.length ? [h('div', { class: 'card notif-card' }, h('div', { class: 'row gap center' }, h('span', { class: 'empty-ico sm' }, '🔔'),
      h('div', { class: 'grow' }, h('b', null, 'Recibe los avisos con la app cerrada'), h('div', { class: 'sub' }, 'Android comprobará tus alertas cada ~15 minutos.')),
      h('button', { class: 'btn sm primary', onclick: async () => { await A.notify.setEnabled(true); draw(); } }, 'Activar')))] : []));
    if (!all.length) {
      body.replaceChildren(h('div', { class: 'empty' }, h('div', { class: 'empty-ico' }, '🔔'), h('b', null, 'Sin alertas todavía'),
        h('p', null, 'Te avisamos cuando un valor llegue a un precio, suba o baje un % en el día, se mueva un % desde ahora o tu inversión gane o pierda un %.'),
        h('button', { class: 'btn primary', onclick: newAlert }, A.icon('plus'), 'Crear una alerta')));
      return;
    }
    const groups = [];
    if (f !== 'off' && on.length) groups.push(['Activas · las más cercanas primero', [...on].sort((a, b) => closeness(a) - closeness(b))]);
    if (f !== 'on' && off.length) groups.push(['Cumplidas y en pausa', [...off].sort((a, b) => (b.hit || 0) - (a.hit || 0))]);
    if (!groups.length) { body.replaceChildren(h('div', { class: 'empty small' }, f === 'on' ? 'No hay alertas activas.' : 'No hay alertas cumplidas.')); return; }
    body.replaceChildren(...groups.map(([title, list]) => h('div', { class: 'card list-card' }, h('div', { class: 'card-title' }, title), ...list.map(rowFor))),
      off.some(a => !a.paused) && f !== 'on' ? h('button', { class: 'btn sm center-self', onclick: async () => { if (await A.confirmSheet('Borrar cumplidas', '¿Borrar todas las alertas ya cumplidas?')) { S().alerts = S().alerts.filter(a => a.on || a.paused); A.save(); A.emit('alerts'); } } }, A.icon('trash'), 'Borrar cumplidas') : null,
      h('p', { class: 'hint' }, 'Toca una alerta para editarla · mantén pulsado para más opciones.'));
  }
  const newAlert = () => A.openSearch(s => A.openAlert(s), 'Alerta para…');
  // Insignia con el número de alertas activas en la barra
  function badge() { const n = S().alerts.filter(a => a.on).length, b = A.$('#nav button[data-view="alerts"]'); if (!b) return; let i = b.querySelector('.nav-badge'); if (!i) { i = h('span', { class: 'nav-badge' }); b.append(i); } i.textContent = n; i.hidden = !n; }

  const V = A.views = A.views || {};
  V.alerts = {
    mount(el) {
      subEl = h('div', { class: 'sub' });
      filterSeg = h('div', { class: 'seg full' }, ...[['on', 'Activas'], ['off', 'Cumplidas'], ['all', 'Todas']].map(([k, l]) => h('button', { 'data-f': k, onclick: () => { S().alertFilter = k; A.save(); draw(); } }, l, h('span', { class: 'n' }))));
      notifEl = h('div'); body = h('div', { class: 'stack' });
      el.append(h('header', { class: 'topbar' }, h('div', { class: 'grow' }, h('h1', null, 'Alertas'), subEl), A.settingsBtn(),
        h('button', { class: 'icon-btn add-btn', 'aria-label': 'Nueva alerta', title: 'Nueva alerta', onclick: newAlert }, A.icon('plus'))),
        h('div', { class: 'scroll-area' }, h('div', { class: 'content-col' }, filterSeg, notifEl, body)));
      draw(); badge();
      A.on('alerts', () => { draw(); badge(); }); A.on('settings', draw);
      let last = 0; A.on('quotes', () => { if (A.currentView === 'alerts' && Date.now() - last > 4000 && !A.touching() && !A.sheetOpen()) { last = Date.now(); draw(); } A.checkAlerts(); });
    },
    show() { draw(); },
    symbols() { return [...new Set(S().alerts.map(a => a.s))]; },
  };
})();
