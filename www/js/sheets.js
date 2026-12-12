/* Hojas modales: base, menú, diálogo de texto, buscador, ficha del valor, alertas y carpetas. */
(() => {
  const A = App, h = A.h;
  const stack = [];
  A.refreshers = new Set(); // objetos con .refresh() que el bucle de datos llama mientras estén abiertos

  // ---------- Base ----------
  A.openSheet = ({ title, body, full = false, actions, onClose, cls = '' }) => {
    const panel = h('div', { class: 'sheet ' + (full ? 'full ' : '') + cls });
    const back = h('div', { class: 'sheet-wrap' }, h('div', { class: 'sheet-scrim', onclick: () => api.close() }), panel);
    if (!full) {
      const handle = h('div', { class: 'sheet-handle' }, h('span'));
      panel.append(handle);
      // Deslizar hacia abajo para cerrar
      let y0 = null;
      handle.addEventListener('pointerdown', e => { y0 = e.clientY; handle.setPointerCapture(e.pointerId); panel.style.transition = 'none'; });
      handle.addEventListener('pointermove', e => { if (y0 != null) panel.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`; });
      handle.addEventListener('pointerup', e => { panel.style.transition = ''; if (y0 != null && e.clientY - y0 > 90) api.close(); else panel.style.transform = ''; y0 = null; });
    }
    if (title != null) panel.append(h('div', { class: 'sheet-title' }, h('h3', null, title), actions || null,
      h('button', { class: 'icon-btn', 'aria-label': 'Cerrar', onclick: () => api.close() }, A.icon('close'))));
    if (body) panel.append(body);
    // Con el teclado abierto, el campo que se está rellenando no debe quedar oculto
    panel.addEventListener('focusin', e => { if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) setTimeout(() => e.target.scrollIntoView({ block: 'center', behavior: 'smooth' }), 350); });
    A.$('#sheets').append(back);
    requestAnimationFrame(() => back.classList.add('in'));
    const api = {
      el: panel,
      close() {
        if (api.closed) return; api.closed = true;
        const i = stack.indexOf(api); if (i >= 0) stack.splice(i, 1);
        back.classList.remove('in'); setTimeout(() => back.remove(), 280);
        onClose && onClose();
      },
    };
    stack.push(api);
    return api;
  };
  A.closeTopSheet = () => { const s = stack[stack.length - 1]; if (s) { s.close(); return true; } return false; };
  A.sheetOpen = () => stack.length > 0;

  // ---------- Menú de acciones ----------
  A.menu = (title, items) => {
    const list = h('div', { class: 'menu' });
    const s = A.openSheet({ title, body: list });
    items.filter(Boolean).forEach(it => list.append(h('button', { class: 'menu-item' + (it.danger ? ' danger' : '') + (it.active ? ' active' : ''),
      onclick: () => { if (!it.keep) s.close(); it.fn(); } }, it.icon ? A.icon(it.icon) : h('span', { class: 'emoji' }, it.emoji || ''), h('span', null, it.label),
      it.active ? A.icon('check', 'end') : null)));
    return s;
  };

  // ---------- Diálogo de texto ----------
  A.promptSheet = (title, value = '', placeholder = '') => new Promise(res => {
    const inp = h('input', { class: 'input', value, placeholder });
    let done = false;
    const ok = () => { done = true; s.close(); res(inp.value.trim()); };
    inp.addEventListener('keydown', e => e.key === 'Enter' && ok());
    const s = A.openSheet({ title, body: h('div', { class: 'pad col' }, inp, h('button', { class: 'btn primary', onclick: ok }, 'Guardar')), onClose: () => !done && res(null) });
    setTimeout(() => inp.focus(), 250);
  });
  A.confirmSheet = (title, text, okLabel = 'Eliminar') => new Promise(res => {
    let done = false;
    const s = A.openSheet({ title, onClose: () => !done && res(false), body: h('div', { class: 'pad col' }, h('p', { class: 'muted' }, text),
      h('div', { class: 'row gap' }, h('button', { class: 'btn', onclick: () => s.close() }, 'Cancelar'),
        h('button', { class: 'btn danger', onclick: () => { done = true; s.close(); res(true); } }, okLabel))) });
  });

  // ---------- Buscador ----------
  A.openSearch = (onPick, title = 'Buscar valor') => {
    const inp = h('input', { class: 'input search-input', placeholder: 'Empresa, índice, cripto… (Apple, IBEX, BTC)', autocomplete: 'off', enterkeyhint: 'search' });
    const res = h('div', { class: 'list' });
    const body = h('div', { class: 'col' }, h('div', { class: 'pad' }, inp), res);
    const s = A.openSheet({ title, body, cls: 'tall' });
    const pick = (sym, name) => {
      A.rememberName(sym, name);
      A.state.recent = [sym, ...(A.state.recent || []).filter(x => x !== sym)].slice(0, 8); A.save();
      s.close(); (onPick || A.openDetail)(sym);
    };
    const row = (sym, name, sub) => {
      const star = h('button', { class: 'icon-btn star' + (A.isFav(sym) ? ' on' : ''), 'aria-label': 'Favorito',
        onclick: e => { e.stopPropagation(); A.rememberName(sym, name); star.classList.toggle('on', A.toggleFav(sym)); } }, A.icon('star'));
      return h('div', { class: 'row-item', onclick: () => pick(sym, name) },
        h('div', { class: 'sym-badge' }, sym.replace(/^\^/, '').slice(0, 4)),
        h('div', { class: 'grow' }, h('div', { class: 'ttl' }, name), h('div', { class: 'sub' }, sub)), star);
    };
    const idle = () => {
      res.replaceChildren();
      const rec = A.state.recent || [];
      if (rec.length) { res.append(h('div', { class: 'section-label' }, 'Recientes')); rec.forEach(sy => res.append(row(sy, A.nameOf(sy), sy))); }
      res.append(h('div', { class: 'section-label' }, 'Populares'));
      const pops = h('div', { class: 'pills pad-x' });
      [['^IXIC', 'NASDAQ'], ['^NYA', 'NYSE'], ['^GSPC', 'S&P 500'], ['^IBEX', 'IBEX 35'], ['^GDAXI', 'DAX'], ['^N225', 'Nikkei'], ['AAPL', 'Apple'], ['NVDA', 'NVIDIA'], ['TSLA', 'Tesla'], ['SAN.MC', 'Santander'], ['BTC-USD', 'Bitcoin'], ['GC=F', 'Oro']]
        .forEach(([sy, n]) => pops.append(h('button', { class: 'pill', onclick: () => pick(sy, n) }, n)));
      res.append(pops);
    };
    let t, seq = 0;
    inp.addEventListener('input', () => {
      clearTimeout(t); const q = inp.value.trim(); if (!q) return idle();
      t = setTimeout(async () => {
        const my = ++seq;
        res.replaceChildren(h('div', { class: 'empty small' }, 'Buscando…'));
        try {
          const r = await A.search(q); if (my !== seq) return;
          res.replaceChildren(...(r.length ? r.map(x => row(x.symbol, x.name, `${x.symbol} · ${x.type}${x.exch ? ' · ' + x.exch : ''}`)) : [h('div', { class: 'empty small' }, 'Sin resultados')]));
        } catch (e) { if (my === seq) res.replaceChildren(h('div', { class: 'empty small' }, 'Error: ' + e.message)); }
      }, 280);
    });
    // Intro: elige el primer resultado (si aún no hay, busca y elige el primero). Antes guardaba el texto tal cual («APPLE» no existe)
    inp.addEventListener('keydown', async e => {
      if (e.key !== 'Enter' || !inp.value.trim()) return;
      e.preventDefault();
      const first = res.querySelector('.row-item'); if (first && !inp.dataset.dirty) { first.click(); return; }
      clearTimeout(t); const q = inp.value.trim(), my = ++seq;
      res.replaceChildren(h('div', { class: 'empty small' }, 'Buscando…'));
      try {
        const r = await A.search(q); if (my !== seq || s.closed) return;
        if (r.length) pick(r[0].symbol, r[0].name); else res.replaceChildren(h('div', { class: 'empty small' }, `No se encontró «${q}». Prueba con el nombre de la empresa o el ISIN.`));
      } catch (er) { res.replaceChildren(h('div', { class: 'empty small' }, 'Error: ' + er.message)); }
    });
    // los resultados en pantalla pueden ser de un texto anterior: marcarlos hasta que llegue la búsqueda nueva
    inp.addEventListener('input', () => { inp.dataset.dirty = '1'; });
    const origReplace = res.replaceChildren.bind(res);
    res.replaceChildren = (...k) => { delete inp.dataset.dirty; return origReplace(...k); };
    idle(); setTimeout(() => inp.focus(), 250);
    return s;
  };

  // ---------- Selector de carpetas ----------
  A.openFolderPicker = sym => {
    const list = h('div', { class: 'menu' });
    const draw = () => list.replaceChildren(...A.state.folders.map(f => {
      const on = f.items.includes(sym);
      return h('button', { class: 'menu-item' + (on ? ' active' : ''), onclick: () => {
        const i = f.items.indexOf(sym); if (i >= 0) f.items.splice(i, 1); else f.items.push(sym);
        A.save(); A.emit('folders'); draw();
      } }, h('span', { class: 'folder-ico', style: `--fc:${f.color}` }, f.icon), h('span', null, f.name), h('span', { class: 'count' }, f.items.length), on ? A.icon('check', 'end') : null);
    }), h('button', { class: 'menu-item', onclick: () => A.editFolder(null, f => { f.items.push(sym); A.save(); A.emit('folders'); draw(); }) }, A.icon('plus'), h('span', null, 'Nueva carpeta')));
    draw();
    A.openSheet({ title: 'Guardar ' + A.nameOf(sym) + ' en…', body: list });
  };

  // ---------- Crear/editar carpeta ----------
  A.editFolder = (folder, onCreated) => {
    const isNew = !folder;
    const f = folder ? { ...folder } : { id: A.uid(), name: '', icon: '📈', color: A.FOLDER_COLORS[1], items: [] };
    const name = h('input', { class: 'input', value: f.name, placeholder: 'Nombre de la carpeta', maxlength: 28 });
    const preview = h('span', { class: 'folder-ico big' });
    const icons = h('div', { class: 'emoji-grid' }), colors = h('div', { class: 'swatches' });
    const paint = () => {
      preview.textContent = f.icon; preview.style.setProperty('--fc', f.color);
      A.$$('button', icons).forEach(b => b.classList.toggle('on', b.textContent === f.icon));
      A.$$('button', colors).forEach(b => b.classList.toggle('on', b.dataset.c === f.color));
    };
    A.FOLDER_ICONS.forEach(ic => icons.append(h('button', { onclick: () => { f.icon = ic; paint(); } }, ic)));
    A.FOLDER_COLORS.forEach(c => colors.append(h('button', { 'data-c': c, style: `--sw:${c}`, onclick: () => { f.color = c; paint(); } })));
    const save = () => {
      f.name = name.value.trim() || 'Sin nombre';
      if (isNew) { A.state.folders.push(f); A.state.curFolder = f.id; onCreated && onCreated(f); }
      else Object.assign(folder, f);
      A.save(); A.emit('folders'); s.close();
    };
    const body = h('div', { class: 'pad col' },
      h('div', { class: 'row gap center' }, preview, name),
      h('div', { class: 'field-label' }, 'Icono'), icons,
      h('div', { class: 'field-label' }, 'Color'), colors,
      h('div', { class: 'row gap' },
        !isNew && f.id !== 'fav' ? h('button', { class: 'btn danger', onclick: async () => {
          if (!await A.confirmSheet('Eliminar carpeta', `¿Eliminar «${f.name}»? Los valores no se borran de otras carpetas.`)) return;
          A.state.folders = A.state.folders.filter(x => x.id !== f.id); A.state.curFolder = 'fav'; A.save(); A.emit('folders'); s.close();
        } }, A.icon('trash'), 'Eliminar') : null,
        h('button', { class: 'btn primary grow', onclick: save }, isNew ? 'Crear carpeta' : 'Guardar')));
    const s = A.openSheet({ title: isNew ? 'Nueva carpeta' : 'Editar carpeta', body });
    paint(); if (isNew) setTimeout(() => name.focus(), 250);
  };

  // ---------- Ficha del valor ----------
  A.openDetail = sym => {
    const st = { r: '1D', type: null, ind: { sma20: A.state.settings.sma20, sma50: A.state.settings.sma50, ema20: A.state.settings.ema20, volume: A.state.settings.volume } };
    const titleName = h('div', { class: 'ttl' }, A.nameOf(sym)), titleSub = h('div', { class: 'sub' }, sym);
    const star = h('button', { class: 'icon-btn star' + (A.isFav(sym) ? ' on' : ''), 'aria-label': 'Favorito', onclick: () => star.classList.toggle('on', A.toggleFav(sym)) }, A.icon('star'));
    const bell = h('button', { class: 'icon-btn', 'aria-label': 'Alerta', onclick: () => A.openAlert(sym) }, A.icon('bell'));
    const price = h('div', { class: 'big-price' }, '–'), chg = h('div', { class: 'big-chg' }), sess = h('span', { class: 'badge' }), extBox = h('div');
    const ranges = h('div', { class: 'seg small scroll' });
    Object.keys(A.RANGES).forEach(k => ranges.append(h('button', { 'data-r': k, onclick: () => { st.r = k; mark(); load(true); } }, k)));
    const types = h('div', { class: 'seg small' });
    [['candle', 'candles'], ['bars', 'bars'], ['line', 'line'], ['area', 'area']].forEach(([t, ic]) => types.append(h('button', { 'data-t': t, title: t, onclick: () => { st.type = t; box.setOpts({ type: t }); mark(); } }, A.icon(ic))));
    const inds = h('div', { class: 'pills' });
    [['sma20', 'SMA 20'], ['sma50', 'SMA 50'], ['ema20', 'EMA 20'], ['volume', 'Volumen']].forEach(([k, l]) => inds.append(h('button', { class: 'pill', 'data-k': k, style: A.INDICATORS[k] ? `--dot:${A.INDICATORS[k].color}` : '', onclick: () => { st.ind[k] = !st.ind[k]; box.setOpts({ ind: st.ind }); mark(); } }, A.INDICATORS[k] ? h('i', { class: 'dot' }) : null, l)));
    const cv = h('div', { class: 'detail-chart' }), msg = h('div', { class: 'overlay-msg' }, 'Cargando…');
    cv.append(msg);
    const stats = h('div', { class: 'stats' });
    const range52 = h('div', { class: 'range52' });
    const mark = () => {
      A.$$('button', ranges).forEach(b => b.classList.toggle('on', b.dataset.r === st.r));
      const t = st.type || A.state.settings.chartType;
      A.$$('button', types).forEach(b => b.classList.toggle('on', b.dataset.t === t));
      A.$$('button', inds).forEach(b => b.classList.toggle('on', !!st.ind[b.dataset.k]));
    };
    const body = h('div', { class: 'detail' },
      h('div', { class: 'detail-head' }, h('button', { class: 'icon-btn', 'aria-label': 'Volver', onclick: () => s.close() }, A.icon('back')),
        h('div', { class: 'grow ellipsis' }, titleName, titleSub), star, bell),
      h('div', { class: 'detail-scroll' },
        h('div', { class: 'price-block' }, price, h('div', { class: 'row gap center wrap' }, chg, sess), extBox),
        h('div', { class: 'toolbar' }, ranges, types),
        cv, h('div', { class: 'toolbar' }, inds),
        h('div', { class: 'card' }, h('div', { class: 'card-title' }, 'Estadísticas'), stats, range52),
        h('div', { class: 'row gap pad-b' },
          h('button', { class: 'btn grow', onclick: () => A.openFolderPicker(sym) }, A.icon('folder'), 'Guardar en lista'),
          h('button', { class: 'btn grow', onclick: () => A.openAlert(sym) }, A.icon('bell'), 'Crear alerta'))));
    const s = A.openSheet({ body, full: true, onClose: () => { A.refreshers.delete(ref); box.destroy(); } });
    const box = new A.ChartBox(cv, { type: null, ind: st.ind });
    let busy = false, seq = 0;
    const stat = (k, v) => h('div', { class: 'stat' }, h('span', null, k), h('b', null, v));
    async function load(reset) {
      if (busy && !reset) return; busy = true;
      const my = ++seq, r0 = st.r;
      if (reset) {
        const c = A.chartCached(sym, r0); // lo último guardado, al instante
        if (c?.bars.length) { msg.hidden = true; box.setData(c.bars, true); } else { msg.textContent = 'Cargando…'; msg.hidden = false; }
      }
      try {
        const d = await A.chart(sym, r0, reset ? {} : { bg: true });
        if (my !== seq || s.closed) return;
        if (!d.bars.length) { msg.textContent = 'Sin datos para este rango'; msg.hidden = false; return; }
        msg.hidden = true;
        box.setData(d.bars, reset);
        box.setExtras(A.holdingExtras ? A.holdingExtras(sym, d.bars, A.isDaily(st.r), b => PCalc.dayKey(b.time), { pf: 'auto', scale: /^(GBp|GBX)$/.test(d.meta.currency || '') ? 100 : 1 }) : null);
        const m = d.meta, q = A.quotes[sym];
        titleName.textContent = m.longName || m.name; titleSub.textContent = `${sym} · ${m.exch || ''} · ${m.currency || ''}`;
        const ref0 = st.r === '1D' ? m.dayPrev : m.prev, c = m.price - ref0, p = c / ref0 * 100;
        price.textContent = A.fmt(m.price);
        chg.className = 'big-chg ' + (c >= 0 ? 'up' : 'down');
        chg.textContent = `${A.fmtChg(c)} (${A.fmtPct(p)}) · ${st.r === '1D' ? 'hoy' : st.r}`;
        const sq = { start: m.start, end: m.end, hasPP: m.hasPP, preStart: m.preStart, postEnd: m.postEnd, ext: m.ext };
        const ss = A.session(sq);
        const extra = ss.phase === 'open' || /^Abre/.test(ss.label) ? ss.label : ss.phase === 'pre' ? 'abre ' + A.fmtTime(m.start) : ss.phase === 'post' ? 'hasta ' + A.fmtTime(m.postEnd) : '';
        sess.textContent = A.sessionText(ss) + (extra ? ' · ' + extra : '');
        sess.className = 'badge ' + ss.phase;
        extBox.replaceChildren(...[A.extEl(sq, 'big')].filter(Boolean));
        const first = st.r === '1D' && d.bars.find(b => !b.ext);
        stats.replaceChildren(stat('Apertura', A.fmt(first ? first.open : null)), stat('Cierre ant.', A.fmt(m.dayPrev)),
          stat('Máx. día', A.fmt(m.dayHigh)), stat('Mín. día', A.fmt(m.dayLow)), stat('Volumen', A.fmtBig(m.volume)), stat('Moneda', m.currency || '–'));
        if (m.h52 && m.l52) {
          const pos = Math.max(0, Math.min(100, (m.price - m.l52) / (m.h52 - m.l52) * 100));
          range52.replaceChildren(h('div', { class: 'row between small muted' }, h('span', null, 'Mín. 52 sem.'), h('span', null, 'Máx. 52 sem.')),
            h('div', { class: 'bar52' }, h('i', { style: `left:${pos}%` })), h('div', { class: 'row between' }, h('b', null, A.fmt(m.l52)), h('b', null, A.fmt(m.h52))));
        }
        void q;
      } catch (e) { if (reset || !box.bars) { msg.textContent = e.message; msg.hidden = false; } }
      finally { if (my === seq) busy = false; }
    }
    const ref = { refresh: () => load(false) };
    A.refreshers.add(ref);
    mark(); load(true);
  };
})();
