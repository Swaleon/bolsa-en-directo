/* Vista Inversiones: varias carteras (reales o experimentos), cada una en su divisa y con la conversión a la tuya;
   evolución desde la compra, comisiones por entidad, productos manuales e inversiones periódicas automáticas. */
(() => {
  const A = App, h = A.h, S = () => A.state, P = PCalc;

  // ---------- Divisas ----------
  A.CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'JPY', 'CAD', 'AUD', 'MXN', 'SEK', 'NOK', 'DKK', 'PLN', 'CNY', 'HKD', 'BRL'];
  const SYMS = { EUR: '€', USD: '$', GBP: '£', JPY: '¥', CNY: '¥', CHF: 'CHF', CAD: 'C$', AUD: 'A$', MXN: 'MX$', HKD: 'HK$', BRL: 'R$', SEK: 'kr', NOK: 'kr', DKK: 'kr', PLN: 'zł' };
  const csym = c => SYMS[c] || c || '';
  A.csym = csym;
  const money = (n, cur, d = 2) => A.fmt(n, cur === 'JPY' ? 0 : d) + ' ' + csym(cur);
  const signed = (n, cur) => (n > 0.004 ? '+' : n < -0.004 ? '−' : '') + money(Math.abs(n), cur);
  const userCur = () => S().settings.baseCur || 'EUR'; // «tu divisa» (Ajustes): solo para mostrar conversiones
  // Fecha de HOY en hora local (no UTC): entre 00:00 y 02:00 en España UTC aún va por ayer y rechazaría compras de hoy
  const todayKey = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  A.todayKey = todayKey;
  const dmy = k => k ? k.split('-').reverse().join('/') : '';
  const fmtIn = n => String(+(+n).toFixed(6)).replace('.', ',');
  const fmtP = n => String(+(+n).toFixed(4)).replace('.', ','); // precios: 4 decimales como máximo
  const isFund = t => t === 'MUTUALFUND';
  const dir = n => n > 0.005 ? 'up' : n < -0.005 ? 'down' : '';
  const FREQ = { weekly: 'Semanal', biweekly: 'Cada 2 semanas', monthly: 'Mensual', quarterly: 'Trimestral', yearly: 'Anual' };
  const FREQ_TXT = { weekly: 'cada semana', biweekly: 'cada 2 semanas', monthly: 'al mes', quarterly: 'al trimestre', yearly: 'al año' };
  const PF_ICONS = ['💼', '🧪', '🏦', '🇺🇸', '🇪🇺', '🇪🇸', '🪙', '📈', '🌍', '🎯', '👴', '🏠'];

  // ---------- Carteras ----------
  const pfs = () => S().portfolios;
  const pfById = id => pfs().find(p => p.id === id);
  const curPf = () => pfById(S().invest.seg) || pfs()[0];
  const txsOf = id => S().tx.filter(t => t.pf === id);
  const manOf = id => S().manuals.filter(m => m.pf === id);
  const plansOf = id => (S().plans || []).filter(p => p.pf === id);
  const hasData = id => txsOf(id).length || manOf(id).length;
  const kindName = k => k === 'exp' ? 'Experimento' : 'Real';

  // ---------- Datos: históricos en memoria (una petición por valor y divisa) ----------
  const ctx = { assets: {}, fxs: {} };
  const loadPair = async (from, to, key) => {
    if (!from || !to || from === to) return;
    const pair = from + to + '=X';
    try { const d = await A.history(pair, key); ctx.fxs[pair] = d.series; } catch (e) { return pair; }
  };
  async function ensureData(id) {
    const pf = pfById(id); if (!pf) return {};
    const list = txsOf(id), mans = manOf(id), syms = [...new Set(list.map(t => t.s))];
    const from = [...list.map(t => t.date), ...mans.map(m => m.date)].sort()[0] || todayKey();
    const errors = {};
    await Promise.all(syms.map(async s => {
      try { const d = await A.history(s, from); ctx.assets[s] = { cur: d.cur, series: d.series, name: d.name, type: d.type, div: d.div }; }
      catch (e) { errors[s] = e.message; }
    }));
    // divisas de activos, comisiones, importes totales y productos manuales → divisa de la cartera; y cartera → tu divisa
    const curs = new Set([...list.flatMap(t => [ctx.assets[t.s]?.cur, t.feeCur, t.total != null ? t.totalCur : null]), ...mans.map(m => m.cur)].filter(c => c && c !== pf.cur));
    const bad = await Promise.all([...[...curs].map(c => loadPair(c, pf.cur, from)), loadPair(pf.cur, userCur(), from)]);
    bad.filter(Boolean).forEach(p => errors[p] = 'sin datos');
    return errors;
  }
  const liveMap = id => { const m = {}; txsOf(id).forEach(t => { const p = A.livePrice(t.s); if (p != null) m[t.s] = p; }); return m; };
  const feeFnFor = pf => p => P.estimateFee(p.broker, p.value, { cross: p.cur !== pf.cur, isFund: isFund(p.type) });
  function compute(id) {
    const pf = pfById(id);
    return P.build({ txs: txsOf(id), manuals: manOf(id), assets: ctx.assets, fxs: ctx.fxs, base: pf.cur, today: todayKey(), live: liveMap(id), feeFn: feeFnFor(pf) });
  }
  // Conversión a tu divisa con el último cambio conocido (null si no hay)
  const toUser = (n, cur) => { if (cur === userCur()) return n; const r = P.fxRate(ctx.fxs, cur, userCur(), todayKey()); return r ? n * r : null; };
  const approx = (n, cur) => { if (cur === userCur()) return null; const v = toUser(n, cur); return v == null ? null : '≈ ' + money(v, userCur()); };

  // ---------- Precio medio por valor (en moneda del activo) para marcas, líneas y alertas ----------
  // pfSel: id de cartera, o 'auto' = todas tus carteras REALES; si no tienes ninguna real con ese valor, las de experimento. Nunca se mezclan.
  function holdingTx(sym, pfSel = 'auto') {
    const all = S().tx.filter(t => t.s === sym);
    if (pfSel !== 'auto') return all.filter(t => t.pf === pfSel);
    const kindOf = t => pfById(t.pf)?.kind || 'real';
    const real = all.filter(t => kindOf(t) === 'real');
    return real.length ? real : all.filter(t => kindOf(t) === 'exp');
  }
  A.holdingAvg = (sym, pfSel = 'auto') => {
    let qty = 0, cost = 0;
    for (const t of P.sortTx(holdingTx(sym, pfSel))) {
      if (t.type === 'buy') { qty += t.qty; cost += t.qty * t.price; }
      else { const a = qty > 0 ? cost / qty : 0; cost -= a * Math.min(t.qty, qty); qty = Math.max(0, qty - t.qty); }
    }
    return qty > 1e-9 ? { qty, avg: cost / qty } : null;
  };
  A.holdingExtras = (sym, bars, daily, keyOf = b => b.key, { pf = 'auto', scale = 1 } = {}) => {
    const mine = P.sortTx(holdingTx(sym, pf)); if (!mine.length) return null;
    const c = A.colors(), out = { markers: [], lines: [] }, hold = A.holdingAvg(sym, pf);
    if (hold) out.lines.push({ price: hold.avg * scale, color: c.acc, title: 'Precio medio' });
    if (daily && bars?.length) for (const t of mine) {
      const b = bars.find(x => keyOf(x) >= t.date); if (!b) continue;
      const size = mine.length > 8 ? 0.7 : 1;
      out.markers.push(t.type === 'buy' ? { time: b.time, position: 'belowBar', color: c.up, shape: 'arrowUp', size } : { time: b.time, position: 'aboveBar', color: c.down, shape: 'arrowDown', size });
    }
    return out;
  };

  // ======================= Inversiones periódicas (anotación automática) =======================
  // Anota las compras pendientes de todos los planes activos. Las ejecuciones van en cola, nunca a la vez
  // (inicio, volver a la app, abrir la vista, crear un plan…): así es imposible duplicar compras y un plan recién creado no espera.
  let planChain = Promise.resolve(0), queued = 0;
  A.plansRun = () => {
    if (queued >= 2) return planChain; // ya hay una ejecución pendiente que verá los cambios
    queued++;
    const p = planChain.then(runPlans).finally(() => queued--);
    planChain = p.catch(() => 0);
    return p;
  };
  async function runPlans() {
    const today = todayKey(); let added = 0; const names = new Set();
    try {
      for (const plan of (S().plans || [])) {
        if (!plan.active) continue;
        const pf = pfById(plan.pf); if (!pf) { plan.active = false; continue; }
        const due = P.planDates(plan, today); if (!due.length) continue;
        let d; try { d = await A.history(plan.s, P.addDays(due[0], -10), 30 * 60e3); } catch { continue; } // sin datos: se reintenta otro día (no se avanza)
        if (d.cur && d.cur !== pf.cur) { const bad = await loadPair(d.cur, pf.cur, P.addDays(due[0], -10)); if (bad) continue; }
        for (const dk of due) {
          const fxAt = k => d.cur && d.cur !== pf.cur ? P.fxRate(ctx.fxs, d.cur, pf.cur, k) : 1;
          const probe = P.planBuy(plan, d.bars, dk, today, 1); if (!probe) break; // ese día aún no ha cerrado
          const fx = fxAt(probe.date); if (!fx) break;
          const cross = !!d.cur && d.cur !== pf.cur, opt = { cross, isFund: isFund(d.type) };
          let fee, buy;
          if (plan.mode === 'amount' && plan.feeIn) { fee = P.estimateFee(plan.broker, plan.value, opt); buy = P.planBuy({ ...plan, value: Math.max(0, plan.value - fee) }, d.bars, dk, today, fx); }
          else { buy = P.planBuy(plan, d.bars, dk, today, fx); fee = buy ? P.estimateFee(plan.broker, buy.qty * buy.price * fx, opt) : 0; }
          if (!buy) break;
          // Se anota la compra y se avanza el plan en el mismo paso (nunca duplica aunque se ejecute dos veces)
          S().tx.push({ id: A.uid(), pf: plan.pf, s: plan.s, name: plan.name || A.nameOf(plan.s), cur: d.cur, type: 'buy', date: buy.date, qty: buy.qty, price: buy.price,
            fee: +fee.toFixed(4), feeCur: pf.cur, total: null, totalCur: null, broker: plan.broker, cust: P.BROKERS[plan.broker]?.cust || 0, plan: plan.id });
          plan.last = dk; added++; names.add(plan.name || A.nameOf(plan.s));
        }
      }
    } finally {
      if (added) { A.save(); A.flush(); A.emit('invest'); A.toast(`📅 ${added === 1 ? 'Anotada 1 compra periódica' : `Anotadas ${added} compras periódicas`} (${[...names].join(', ')})`); }
    }
    return added;
  }

  // ======================= Vista =======================
  let el, chipsEl, overviewEl, sumEl, plansEl, chartCard, listEl, subEl, chart, valSeries, invSeries, lastRes = null, errors = {};
  let rangeKey = S().invest.range || 'MAX', loadSeq = 0;
  const RANGES = { '1M': 30, '6M': 182, '1A': 365, 'MAX': 0 };

  async function refresh() {
    const my = ++loadSeq, pf = curPf();
    drawChips();
    try {
      if (hasData(pf.id) || pf.cur !== userCur()) { subEl.textContent = 'Cargando históricos…'; errors = await ensureData(pf.id); }
      if (my !== loadSeq) return;
      lastRes = compute(pf.id); paint();
      drawOverview();
    } catch (e) { subEl.textContent = 'Error: ' + e.message; }
  }
  const repaint = () => { if (!el?.classList.contains('on') || !lastRes || A.touching() || A.sheetOpen()) return; lastRes = compute(curPf().id); paint(); drawOverview(false); };

  function stat(label, value, cls = '', tip, sub) {
    return h('div', { class: 'stat' }, h('span', null, label, tip ? h('button', { class: 'tip', 'aria-label': 'Qué significa', onclick: () => A.openSheet({ title: label, body: h('div', { class: 'pad' }, h('p', null, tip)) }) }, A.icon('info')) : null),
      h('b', { class: cls }, value, sub ? h('small', { class: 'conv' }, sub) : null));
  }

  function drawChips() {
    const cur = curPf();
    chipsEl.replaceChildren(...pfs().map(p => {
      const b = h('button', { class: 'folder-chip' + (p.id === cur.id ? ' on' : ''), style: `--fc:${p.kind === 'exp' ? '#a855f7' : 'var(--acc)'}`,
        onclick: () => { if (p.id === S().invest.seg) return; S().invest.seg = p.id; A.save(); lastRes = null; sumEl.replaceChildren(); listEl.replaceChildren(); plansEl.replaceChildren(); refresh(); } },
        h('span', null, p.icon || '💼'), p.name, h('span', { class: 'count' }, p.cur));
      A.longPress(b, () => editPortfolio(p)); return b;
    }), h('button', { class: 'folder-chip add', 'aria-label': 'Nueva cartera', title: 'Nueva cartera', onclick: () => editPortfolio(null) }, A.icon('plus')));
    A.$('.folder-chip.on', chipsEl)?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }

  // Resumen de todas las carteras en tu divisa (reales y experimentos por separado; nunca se suman entre sí)
  async function drawOverview(load = true) {
    const withData = pfs().filter(p => hasData(p.id));
    if (withData.length < 2) { overviewEl.replaceChildren(); return; }
    const rows = [], tot = { real: 0, exp: 0 }, ok = { real: true, exp: true };
    for (const p of withData) {
      if (load) await ensureData(p.id);
      const r = compute(p.id), v = r.totals.value, u = toUser(v, p.cur);
      if (u == null) ok[p.kind] = false; else tot[p.kind] += u;
      rows.push(h('button', { class: 'ov-row' + (p.id === curPf().id ? ' on' : ''), onclick: () => { S().invest.seg = p.id; A.save(); refresh(); } },
        h('span', null, p.icon || '💼'), h('span', { class: 'grow ellipsis' }, p.name, h('small', null, kindName(p.kind))),
        h('span', { class: 'right' }, h('b', null, money(v, p.cur)), p.cur !== userCur() && u != null ? h('small', null, '≈ ' + money(u, userCur())) : null)));
    }
    overviewEl.replaceChildren(h('div', { class: 'card ov' },
      h('div', { class: 'row between center wrap gap' }, h('div', { class: 'card-title' }, 'Tus carteras'),
        h('div', { class: 'ov-tot' }, withData.some(p => p.kind === 'real') ? h('span', null, 'Real: ', h('b', null, (ok.real ? '' : '≈ ') + money(tot.real, userCur()))) : null,
          withData.some(p => p.kind === 'exp') ? h('span', null, 'Experimentos: ', h('b', null, money(tot.exp, userCur()))) : null)), ...rows));
  }

  function paint() {
    const pf = curPf(), res = lastRes, t = res.totals, has = res.positions.length || res.closed.length, cur = pf.cur;
    const bad = Object.keys(errors);
    subEl.textContent = (bad.length ? `⚠ Sin datos de ${bad.join(', ')} · ` : '') + (res.warnings.length ? `⚠ Sin tipo de cambio para ${res.warnings.join(', ')} · ` : '') + `${kindName(pf.kind)} · en ${cur}` + (cur !== userCur() ? ` (≈ ${userCur()})` : '');
    drawPlans();
    if (!has) { sumEl.replaceChildren(); chartCard.hidden = true; emptyState(); return; }
    chartCard.hidden = false;
    const day = t.day, dayPct = t.value - day > 0 ? day / (t.value - day) * 100 : null, conv = approx(t.value, cur);
    sumEl.replaceChildren(h('div', { class: 'card summary' },
      h('div', { class: 'sum-label' }, (pf.icon || '💼') + ' ' + pf.name + ' · valor de la cartera'),
      h('div', { class: 'big-price' }, money(t.value, cur)),
      conv ? h('div', { class: 'conv-line' }, conv, h('span', { class: 'muted' }, ' en tu divisa')) : null,
      h('div', { class: 'row gap wrap sum-chips' },
        h('span', { class: 'chip big ' + dir(t.total) }, (t.total >= 0 ? '▲ ' : '▼ ') + signed(t.total, cur) + ' total' + (t.pct != null ? ` · latente ${A.fmtPct(t.pct)}` : '')),
        day ? h('span', { class: 'chip big ' + dir(day) }, 'Hoy ' + signed(day, cur) + (dayPct != null ? ` (${A.fmtPct(dayPct)})` : '')) : null),
      h('div', { class: 'stats' },
        stat('Invertido', money(t.cost, cur), '', null, approx(t.cost, cur)),
        stat('Ganancia latente', signed(t.unreal, cur), dir(t.unreal)),
        stat('Ganancia realizada', signed(t.realized, cur), dir(t.realized)),
        stat('Comisiones pagadas', money(t.fees, cur), '', 'Comisiones de compra y venta anotadas. Ya están incluidas en el «Invertido» de cada posición.'),
        stat('Custodia acumulada (est.)', money(t.custody, cur), '', 'Gasto de custodia anual estimado, repartido por días mientras mantienes la posición. Es una aproximación según la entidad elegida.'),
        stat('Valor neto estimado', money(t.net, cur), '', 'Lo que recibirías aprox. si vendieras hoy todo: valor actual menos la comisión estimada de venta y la custodia acumulada. Los gastos internos de un fondo (TER) NO se restan: ya están dentro de su precio.', approx(t.net, cur)))));
    paintChart(res); paintList(res);
  }

  function emptyState() {
    const pf = curPf(), exp = pf.kind === 'exp';
    listEl.replaceChildren(h('div', { class: 'empty' }, h('div', { class: 'empty-ico' }, pf.icon || '💼'),
      h('b', null, exp ? 'Sin experimentos todavía' : `«${pf.name}» está vacía`),
      h('p', null, exp ? 'Simula una compra con la fecha y cantidad que quieras para ver cuánto habrías ganado o perdido. No afecta a tus carteras reales.'
        : 'Añade lo que has comprado (acción, ETF, fondo, cripto…), la cantidad y el precio, y verás cómo evoluciona desde la fecha de compra.'),
      h('button', { class: 'btn primary', onclick: () => openTx({ pf: pf.id }) }, A.icon('plus'), exp ? 'Crear un experimento' : 'Añadir una compra'),
      h('button', { class: 'btn', onclick: () => openPlan({ pf: pf.id }) }, '📅 Programar inversión periódica'),
      h('button', { class: 'btn', onclick: () => openManual({ pf: pf.id }) }, 'Producto sin cotización (plan de pensiones…)')));
  }

  function drawPlans() {
    const pf = curPf(), list = plansOf(pf.id), today = todayKey();
    if (!list.length) { plansEl.replaceChildren(); return; }
    plansEl.replaceChildren(h('div', { class: 'card list-card' }, h('div', { class: 'row between center' }, h('div', { class: 'card-title' }, '📅 Inversiones periódicas'),
      h('button', { class: 'link pad-x', onclick: () => openPlan({ pf: pf.id }) }, '+ Programar')),
      ...list.map(p => {
        const next = p.active ? P.planNext(p, today) : null, n = S().tx.filter(t => t.plan === p.id).length;
        const sw = h('input', { type: 'checkbox', class: 'switch', checked: !!p.active, 'aria-label': 'Activo', onclick: e => e.stopPropagation(),
          onchange: e => { p.active = e.target.checked; A.save(); A.emit('invest'); if (p.active) A.plansRun(); drawPlans(); } });
        return h('div', { class: 'row-item', onclick: () => openPlan({ edit: p }) },
          h('div', { class: 'sym-badge' }, '📅'),
          h('div', { class: 'grow ellipsis' }, h('div', { class: 'ttl' }, p.name || A.nameOf(p.s)),
            h('div', { class: 'sub' }, (p.mode === 'qty' ? `${A.fmt(p.value, p.value % 1 ? 4 : 0)} uds.` : money(p.value, pf.cur)) + ' ' + FREQ_TXT[p.freq] +
              (next ? ` · próxima ${dmy(next)}` : p.active ? ' · finalizado' : ' · en pausa') + (n ? ` · ${n} anotadas` : ''))),
          sw);
      })));
  }

  function paintChart(res) {
    if (!chart) return;
    const c = A.colors(), days = RANGES[rangeKey], from = days ? P.addDays(todayKey(), -days) : '';
    let ser = res.series.filter(p => p.key >= from);
    if (ser.length < 2 && res.series.length) ser = res.series.slice(-2);
    const col = res.totals.total >= 0 ? c.up : c.down;
    valSeries.applyOptions({ lineColor: col, topColor: A.alpha(col, .3), bottomColor: A.alpha(col, 0) });
    invSeries.applyOptions({ color: c.mut });
    valSeries.setData(ser.map(p => ({ time: p.key, value: p.value })));
    invSeries.setData(ser.map(p => ({ time: p.key, value: p.invested })));
    chart.timeScale().fitContent();
    A.$$('button', chartCard.querySelector('.seg')).forEach(b => b.classList.toggle('on', b.dataset.r === rangeKey));
  }

  function paintList(res) {
    const pf = curPf(), cur = pf.cur;
    const rows = res.positions.map(p => {
      const sub = p.manual ? 'Producto manual · desde ' + dmy(p.date) : `${A.fmt(p.qty, p.qty % 1 ? 4 : 0)} × ${A.fmt(p.avgAsset, 2)} ${csym(p.cur)}` + (S().tx.some(t => t.pf === pf.id && t.s === p.s && t.plan) ? ' · 📅' : '');
      return h('div', { class: 'row-item', onclick: () => p.manual ? openManual({ edit: S().manuals.find(m => m.id === p.id) }) : openPosition(p.s) },
        h('div', { class: 'sym-badge' }, p.manual ? '✍' : p.s.replace(/^\^/, '').slice(0, 4)),
        h('div', { class: 'grow ellipsis' }, h('div', { class: 'ttl' }, p.name), h('div', { class: 'sub' }, sub)),
        h('div', { class: 'right' }, h('div', { class: 'price' }, money(p.value, cur)),
          h('span', { class: 'chip ' + dir(p.unreal) }, (p.pct != null ? A.fmtPct(p.pct) : '–'))));
    });
    const kids = [h('div', { class: 'card list-card' }, h('div', { class: 'card-title' }, `Posiciones (${res.positions.length})`), ...rows)];
    if (res.closed.length) kids.push(h('div', { class: 'card list-card' }, h('div', { class: 'card-title' }, 'Posiciones cerradas'),
      ...res.closed.map(p => h('div', { class: 'row-item', onclick: () => openPosition(p.s) },
        h('div', { class: 'sym-badge' }, p.s.slice(0, 4)), h('div', { class: 'grow ellipsis' }, h('div', { class: 'ttl' }, p.name), h('div', { class: 'sub' }, 'Vendida del todo')),
        h('div', { class: 'right' }, h('span', { class: 'chip ' + dir(p.realized) }, signed(p.realized, cur)))))));
    kids.push(h('div', { class: 'row gap wrap center-x' },
      h('button', { class: 'btn sm', onclick: () => openPlan({ pf: pf.id }) }, '📅 Programar periódica'),
      h('button', { class: 'btn sm', onclick: () => openManual({ pf: pf.id }) }, '✍ Producto manual')));
    kids.push(h('p', { class: 'hint' }, 'Estimación orientativa. Revisa siempre los extractos de tu entidad: las comisiones reales pueden variar.'));
    listEl.replaceChildren(...kids);
  }

  // ======================= Detalle de posición =======================
  function openPosition(sym) {
    const pf = curPf(), cur = pf.cur, mine = () => P.sortTx(S().tx.filter(t => t.s === sym && t.pf === pf.id));
    if (!mine().length) return;
    const name = h('div', { class: 'ttl' }, A.nameOf(sym)), sub = h('div', { class: 'sub' }, sym + ' · ' + pf.name);
    const price = h('div', { class: 'big-price' }, '–'), chg = h('div', { class: 'big-chg' }), conv = h('div', { class: 'conv-line' });
    const stats = h('div', { class: 'stats' }), txList = h('div', { class: 'list' });
    const cv = h('div', { class: 'detail-chart pos-chart' }), msg = h('div', { class: 'overlay-msg' }, 'Cargando…'); cv.append(msg);
    let range = 'Compra', box = null;
    const ranges = h('div', { class: 'seg small' }, ...['Compra', '1A', '5A'].map(k => h('button', { 'data-r': k, onclick: () => { range = k; mark(); loadChart(); } }, k)));
    const mark = () => A.$$('button', ranges).forEach(b => b.classList.toggle('on', b.dataset.r === range));
    const body = h('div', { class: 'detail' },
      h('div', { class: 'detail-head' }, h('button', { class: 'icon-btn', 'aria-label': 'Volver', onclick: () => s.close() }, A.icon('back')), h('div', { class: 'grow ellipsis' }, name, sub),
        h('button', { class: 'icon-btn', 'aria-label': 'Crear alerta', title: 'Alerta sobre tu precio medio', onclick: () => A.openAlert(sym, { type: 'avg', pf: pf.id }) }, A.icon('bell')),
        h('button', { class: 'icon-btn', 'aria-label': 'Ver ficha', title: 'Ficha del valor', onclick: () => A.openDetail(sym) }, A.icon('chart'))),
      h('div', { class: 'detail-scroll' },
        h('div', { class: 'price-block' }, price, conv, chg),
        h('div', { class: 'toolbar' }, ranges), cv,
        h('div', { class: 'chart-legend' }, h('span', { class: 'up' }, '▲'), ' compra · ', h('span', { class: 'down' }, '▼'), ' venta · ', h('span', { class: 'acc' }, '┅'), ' tu precio medio'),
        h('div', { class: 'row gap' }, h('button', { class: 'btn primary grow', onclick: () => openTx({ pf: pf.id, s: sym, type: 'buy' }) }, A.icon('plus'), 'Comprar más'),
          h('button', { class: 'btn grow', onclick: () => openTx({ pf: pf.id, s: sym, type: 'sell' }) }, 'Vender'),
          h('button', { class: 'btn', title: 'Programar inversión periódica', onclick: () => openPlan({ pf: pf.id, s: sym }) }, '📅')),
        h('div', { class: 'card' }, h('div', { class: 'card-title' }, 'Resumen'), stats),
        h('div', { class: 'card list-card' }, h('div', { class: 'card-title' }, 'Operaciones'), txList), h('p', { class: 'hint' }, 'Toca una operación para editarla o borrarla. 📅 = anotada por una inversión periódica.')));
    const s = A.openSheet({ body, full: true, onClose: () => { A.refreshers.delete(ref); box?.destroy(); if (openPosition.cur === s) openPosition.cur = null; } });
    const paintStats = () => {
      if (s.closed) return;
      const res = compute(pf.id), p = [...res.positions, ...res.closed].find(x => x.s === sym); if (!p) return;
      name.textContent = p.name;
      price.textContent = money(p.value, cur); conv.textContent = approx(p.value, cur) || '';
      const tot = p.unreal + p.realized; chg.className = 'big-chg ' + dir(tot);
      chg.textContent = `${signed(tot, cur)} · ${p.open ? 'ganancia total' : 'posición cerrada'}${p.open && p.pct != null ? ` · latente ${A.fmtPct(p.pct)}` : ''}`;
      const sellFee = p.open ? feeFnFor(pf)(p) : 0;
      stats.replaceChildren(
        stat('Cantidad', A.fmt(p.qty, p.qty % 1 ? 6 : 0)), stat('Precio medio', A.fmt(p.avgAsset, 4) + ' ' + csym(p.cur)),
        stat('Precio actual', p.price != null ? A.fmt(p.price, 4) + ' ' + csym(p.cur) : '–'), stat('Coste total', money(p.cost, cur)),
        stat('Valor actual', money(p.value, cur)), stat('Ganancia latente', signed(p.unreal, cur), dir(p.unreal)),
        stat('Ganancia realizada', signed(p.realized, cur), dir(p.realized)), stat('Comisiones', money(p.fees, cur)),
        stat('Venta (comisión est.)', money(sellFee, cur), '', 'Comisión estimada si vendieras hoy, según la entidad de tu última compra.'),
        stat('Valor neto est.', money(p.value - sellFee, cur)));
    };
    const drawTx = () => txList.replaceChildren(...mine().reverse().map(t => h('div', { class: 'row-item', onclick: () => A.menu(`${t.type === 'buy' ? 'Compra' : 'Venta'} · ${dmy(t.date)}`, [
      { icon: 'edit', label: 'Editar', fn: () => openTx({ edit: t }) },
      { icon: 'trash', label: 'Borrar operación', danger: true, fn: async () => { if (await A.confirmSheet('Borrar operación', 'Se recalculará toda la cartera.' + (t.plan ? ' (Es de una inversión periódica: no se volverá a anotar.)' : ''))) deleteTx(t.id); } }]) },
      h('span', { class: 'tx-badge ' + t.type }, t.plan ? '📅' : t.type === 'buy' ? 'C' : 'V'),
      h('div', { class: 'grow ellipsis' }, h('div', { class: 'ttl' }, `${A.fmt(t.qty, t.qty % 1 ? 6 : 0)} × ${A.fmt(t.price, 4)} ${csym(ctx.assets[t.s]?.cur || t.cur || '')}`),
        h('div', { class: 'sub' }, dmy(t.date) + (t.fee ? ` · comisión ${money(t.fee, t.feeCur || cur)}` : '') + (t.broker && t.broker !== 'none' ? ' · ' + (P.BROKERS[t.broker]?.name || '') : ''))),
      h('div', { class: 'right' }, h('div', { class: 'price' }, money(t.qty * t.price * (P.fxRate(ctx.fxs, ctx.assets[t.s]?.cur || t.cur, cur, t.date) || 1), cur))))));
    async function loadChart() {
      msg.textContent = 'Cargando…'; msg.hidden = false;
      const first = mine()[0].date, from = range === 'Compra' ? P.addDays(first, -10) : P.addDays(todayKey(), range === '1A' ? -365 : -1825);
      try {
        const d = await A.history(sym, from); if (s.closed) return;
        let bars = d.bars.filter(b => b.key >= (range === 'Compra' ? P.addDays(first, -7) : from));
        if (!bars.length) bars = d.bars.slice(-30);
        if (!box) box = new A.ChartBox(cv, { type: 'area', ind: { sma20: false, sma50: false, ema20: false, volume: false } });
        msg.hidden = true; box.setData(bars, true);
        box.setExtras(A.holdingExtras(sym, bars, true, undefined, { pf: pf.id, scale: 1 })); // el histórico ya está en libras, no en peniques
      } catch (e) { msg.textContent = e.message; }
    }
    const ref = { refresh: paintStats };
    A.refreshers.add(ref); mark(); paintStats(); drawTx(); loadChart();
    s.redraw = () => { if (!mine().length) return s.close(); paintStats(); drawTx(); loadChart(); };
    openPosition.cur = s;
  }

  // ======================= Cambios =======================
  function deleteTx(id) { S().tx = S().tx.filter(t => t.id !== id); A.save(); A.flush(); afterChange('Operación borrada'); }
  function afterChange(msg) {
    A.emit('invest'); if (msg) A.toast(msg);
    openPosition.cur?.redraw?.();
    if (el.classList.contains('on')) refresh();
  }
  A.on('invest', () => { if (el?.classList.contains('on')) { drawPlans(); } });

  // Selector de cartera para formularios
  function pfPicker(st, onChange) {
    const wrap = h('div', { class: 'pills wrap' });
    const draw = () => wrap.replaceChildren(...pfs().map(p => h('button', { class: 'pill' + (p.id === st.pf ? ' on' : ''), onclick: () => { st.pf = p.id; draw(); onChange && onChange(); } }, `${p.icon || '💼'} ${p.name} · ${p.cur}`)));
    draw(); return wrap;
  }
  const brokerSelect = val => { const s = h('select', { class: 'input' }, ...Object.entries(P.BROKERS).map(([k, b]) => h('option', { value: k }, b.name))); s.value = val; return s; };

  // ======================= Añadir / editar operación =======================
  function openTx(o = {}) {
    const edit = o.edit, e = edit || {};
    const st = {
      pf: e.pf || o.pf || curPf().id, s: e.s || o.s || null, name: e.name || (o.s ? A.nameOf(o.s) : ''), cur: e.cur || '', type: e.type || o.type || 'buy', fundT: false,
      last: 'qty', broker: e.broker || S().invest.broker || 'none', feeTouched: !!edit, priceTouched: !!edit, custTouched: !!edit,
    };
    const pfC = () => pfById(st.pf)?.cur || 'EUR';
    const typeSeg = h('div', { class: 'seg full' }, ...[['buy', 'Compra'], ['sell', 'Venta']].map(([v, l]) => h('button', { 'data-v': v, onclick: () => { st.type = v; markType(); recalc(); } }, l)));
    const markType = () => A.$$('button', typeSeg).forEach(b => b.classList.toggle('on', b.dataset.v === st.type));
    const inp = extra => h('input', { class: 'input', inputmode: 'decimal', autocomplete: 'off', ...extra });
    const symBtn = h('button', { class: 'pick-btn', onclick: () => A.openSearch(async sym => { st.s = sym; st.name = A.nameOf(sym); st.cur = ''; st.priceTouched = false; drawSym(); await loadRef(); }, 'Elegir valor') });
    const dateIn = h('input', { class: 'input', type: 'date', value: e.date || todayKey(), max: todayKey() });
    const priceIn = inp({ placeholder: '0,00', value: e.price != null ? fmtP(e.price) : '' }), qtyIn = inp({ placeholder: '0', value: e.qty != null ? fmtIn(e.qty) : '' }), amtIn = inp({ placeholder: '0,00' });
    const feeIn = inp({ placeholder: '0,00', value: e.fee != null ? fmtIn(e.fee) : '' }), custIn = inp({ placeholder: '0', value: e.cust != null ? fmtIn(e.cust) : '' }), totIn = inp({ placeholder: 'Opcional', value: e.total != null ? fmtIn(e.total) : '' });
    const brokerSel = brokerSelect(st.broker);
    const hint = h('div', { class: 'hint left' }), feeNote = h('div', { class: 'hint left' }), sum = h('div', { class: 'tx-sum' }), err = h('div', { class: 'form-err', hidden: true });
    const labels = { price: h('span'), amt: h('span'), fee: h('span'), tot: h('span') };
    const curLbl = () => csym(st.cur) || 'moneda del activo';
    const fxNow = date => st.cur && st.cur !== pfC() ? (P.fxRate(ctx.fxs, st.cur, pfC(), date) || null) : 1;
    function recalc() {
      const price = P.parseNum(priceIn.value), qty = P.parseNum(qtyIn.value), amt = P.parseNum(amtIn.value);
      if (st.last === 'qty' && price > 0 && qty > 0) amtIn.value = fmtIn(qty * price);
      else if (st.last === 'amt' && price > 0 && amt > 0) qtyIn.value = fmtIn(amt / price);
      const q2 = P.parseNum(qtyIn.value), gross = price * q2, fx = fxNow(dateIn.value), grossPf = gross * (fx || 1), pc = pfC();
      if (!st.feeTouched) feeIn.value = grossPf > 0 ? fmtIn(P.estimateFee(st.broker, grossPf, { cross: !!st.cur && st.cur !== pc, isFund: st.fundT })) : '';
      if (!st.custTouched) custIn.value = fmtIn(P.BROKERS[st.broker]?.cust || 0);
      const fee = P.parseNum(feeIn.value) || 0, tot = P.parseNum(totIn.value);
      const cost = isFinite(tot) && tot > 0 ? tot : (st.type === 'buy' ? grossPf + fee : grossPf - fee);
      labels.price.textContent = `Precio por unidad (${curLbl()})`; labels.amt.textContent = `Importe (${curLbl()})`;
      labels.fee.textContent = `Comisión (${csym(pc)})`; labels.tot.textContent = `Importe total cobrado por tu entidad (${csym(pc)})`;
      const cv = grossPf > 0 ? approx(cost, pc) : null;
      sum.replaceChildren(h('span', null, st.type === 'buy' ? 'Coste total estimado' : 'Cobro neto estimado'), h('b', null, grossPf > 0 ? money(cost, pc) : '–'),
        fx === null ? h('small', null, '⚠ Sin tipo de cambio: se usa 1:1') : (st.cur && st.cur !== pc ? h('small', null, `Cambio ${st.cur}/${pc}: ${A.fmt(fx, 4)}`) : null),
        cv ? h('small', null, cv + ' en tu divisa') : null);
      feeNote.textContent = st.broker === 'none' ? 'Sin comisiones.' : (st.feeTouched ? 'Comisión editada por ti.' : `Estimada según ${P.BROKERS[st.broker].name} (orientativa: ajústala a tu tarifa real).`);
    }
    function drawSym() {
      symBtn.replaceChildren(h('div', { class: 'grow ellipsis' }, st.s ? h('div', { class: 'ttl' }, st.name || st.s) : h('div', { class: 'ttl muted' }, 'Elegir valor…'),
        h('div', { class: 'sub' }, st.s ? st.s + (st.cur ? ' · cotiza en ' + st.cur : '') : 'Acción, ETF, fondo (por ISIN), cripto, índice…')), A.icon('search'));
      symBtn.disabled = !!edit;
    }
    async function loadRef() { // moneda y precio de cierre de la fecha elegida
      if (!st.s) { recalc(); return; }
      const key = dateIn.value || todayKey(), my = st.s;
      hint.textContent = 'Buscando precio…';
      try {
        const d = await A.history(my, P.addDays(key, -10)); if (my !== st.s) return;
        st.cur = d.cur; st.fundT = isFund(d.type); st.name = d.name || st.name;
        ctx.assets[my] = { cur: d.cur, series: d.series, name: d.name, type: d.type, div: d.div };
        await loadPair(d.cur, pfC(), P.addDays(key, -10)); await loadPair(pfC(), userCur(), P.addDays(key, -10));
        const close = P.at(d.series, key, false), kOn = d.bars.filter(b => b.key <= key).pop();
        if (close != null) {
          hint.replaceChildren(`Cierre del ${dmy(kOn.key)}: ${A.fmt(close, 4)} ${csym(d.cur)} `, h('button', { class: 'link', onclick: () => { priceIn.value = fmtP(close); st.priceTouched = true; recalc(); } }, 'Usar'));
          if (!st.priceTouched) priceIn.value = fmtP(close);
        } else hint.textContent = 'No hay cotización anterior a esa fecha para este valor.';
      } catch (er) { hint.textContent = 'No se pudo obtener el precio (' + er.message + '). Puedes escribirlo a mano.'; }
      drawSym(); recalc();
    }
    priceIn.addEventListener('input', () => { st.priceTouched = true; recalc(); });
    qtyIn.addEventListener('input', () => { st.last = 'qty'; recalc(); });
    amtIn.addEventListener('input', () => { st.last = 'amt'; recalc(); });
    feeIn.addEventListener('input', () => { st.feeTouched = true; recalc(); });
    custIn.addEventListener('input', () => { st.custTouched = true; recalc(); });
    totIn.addEventListener('input', recalc);
    dateIn.addEventListener('change', loadRef);
    brokerSel.addEventListener('change', () => { st.broker = brokerSel.value; st.feeTouched = false; st.custTouched = false; recalc(); });

    function save() {
      const date = dateIn.value, price = P.parseNum(priceIn.value), qty = P.parseNum(qtyIn.value), fee = feeIn.value.trim() ? P.parseNum(feeIn.value) : 0;
      const tot = totIn.value.trim() ? P.parseNum(totIn.value) : null, cust = custIn.value.trim() ? P.parseNum(custIn.value) : 0;
      const bad = m => { err.textContent = m; err.hidden = false; err.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return false; };
      if (!st.s) return bad('Elige primero el valor.');
      if (!date || date > todayKey()) return bad('La fecha no puede ser futura.');
      if (!(price > 0)) return bad('Escribe un precio mayor que 0.');
      if (!(qty > 0)) return bad('Escribe una cantidad mayor que 0.');
      if (!isFinite(fee) || fee < 0) return bad('La comisión no es válida.');
      if (tot != null && !(tot > 0)) return bad('El importe total no es válido.');
      const pc = pfC();
      const tx = { id: edit?.id || A.uid(), pf: st.pf, s: st.s, name: st.name, cur: st.cur || ctx.assets[st.s]?.cur || '', type: st.type, date, qty, price, fee,
        feeCur: edit && edit.pf === st.pf ? (edit.feeCur || pc) : pc, total: tot, totalCur: tot != null ? pc : null, broker: st.broker, cust, ...(edit?.plan ? { plan: edit.plan } : {}) };
      const rest = S().tx.filter(t => t.id !== tx.id), errs = P.validate([...rest.filter(t => t.pf === st.pf), tx]);
      if (errs.length) return bad(errs[0].msg + '. Revisa las fechas y cantidades.');
      S().tx = [...rest, tx]; S().invest.broker = st.broker; S().invest.seg = st.pf;
      A.rememberName(st.s, st.name); A.save(); A.flush(); sheet.close();
      afterChange(edit ? 'Operación actualizada' : (st.type === 'buy' ? '✓ Compra anotada' : '✓ Venta anotada'));
    }
    const body = h('div', { class: 'pad col tx-form' },
      h('div', null, h('div', { class: 'field-label' }, 'Cartera'), pfPicker(st, loadRef)), symBtn,
      !edit && !st.s ? h('button', { class: 'link left', onclick: () => { sheet.close(); openManual({ pf: st.pf }); } }, 'Mi producto no cotiza (plan de pensiones, fondo no encontrado…)') : null,
      h('div', null, h('div', { class: 'field-label' }, 'Operación'), typeSeg),
      h('div', null, h('div', { class: 'field-label' }, 'Fecha'), dateIn),
      h('div', null, h('div', { class: 'field-label' }, labels.price), priceIn, hint),
      h('div', { class: 'row gap' }, h('div', { class: 'grow' }, h('div', { class: 'field-label' }, 'Cantidad'), qtyIn), h('div', { class: 'grow' }, h('div', { class: 'field-label' }, labels.amt), amtIn)),
      h('div', null, h('div', { class: 'field-label' }, 'Entidad / bróker'), brokerSel),
      h('div', null, h('div', { class: 'field-label' }, labels.fee), feeIn, feeNote),
      h('details', { class: 'adv' }, h('summary', null, 'Opciones avanzadas'),
        h('div', { class: 'col' }, h('div', null, h('div', { class: 'field-label' }, 'Custodia anual (%)'), custIn, h('div', { class: 'hint left' }, 'Se estima por días mientras mantengas la posición.')),
          h('div', null, h('div', { class: 'field-label' }, labels.tot), totIn, h('div', { class: 'hint left' }, 'Si lo escribes, sustituye al cálculo (úsalo si tienes el extracto).')))),
      sum, err, h('button', { class: 'btn primary', onclick: save }, edit ? 'Guardar cambios' : 'Guardar operación'));
    const sheet = A.openSheet({ title: edit ? 'Editar operación' : 'Nueva operación', body, cls: 'tall' });
    markType(); drawSym(); recalc(); loadRef();
    if (edit) amtIn.value = fmtIn(edit.qty * edit.price);
  }
  A.openTx = openTx;

  // ======================= Inversión periódica =======================
  function openPlan(o = {}) {
    const edit = o.edit, e = edit || {}, today = todayKey();
    const st = { pf: e.pf || o.pf || curPf().id, s: e.s || o.s || null, name: e.name || (o.s ? A.nameOf(o.s) : ''), mode: e.mode || 'amount', freq: e.freq || 'monthly',
      broker: e.broker || S().invest.broker || 'none', feeIn: !!e.feeIn, notify: e.notify !== false };
    const started = !!e.last;
    const pfC = () => pfById(st.pf)?.cur || 'EUR';
    const symBtn = h('button', { class: 'pick-btn', onclick: () => { if (started) return; A.openSearch(sym => { st.s = sym; st.name = A.nameOf(sym); drawSym(); upd(); loadName(); }, 'Valor a comprar'); } });
    const loadName = () => st.s && A.history(st.s, P.addDays(today, -10)).then(d => { if (d.name && d.sym === st.s) { st.name = d.name; drawSym(); } }).catch(() => {});
    const drawSym = () => { symBtn.replaceChildren(h('div', { class: 'grow ellipsis' }, h('div', { class: 'ttl' + (st.s ? '' : ' muted') }, st.s ? (st.name || st.s) : 'Elegir valor…'), h('div', { class: 'sub' }, st.s || 'ETF, fondo (por ISIN), acción, cripto…')), A.icon('search')); symBtn.disabled = started; };
    const modeSeg = h('div', { class: 'seg full' }, ...[['amount', 'Importe fijo'], ['qty', 'Cantidad fija']].map(([v, l]) => h('button', { 'data-v': v, onclick: () => { st.mode = v; mark(); upd(); } }, l)));
    const valIn = h('input', { class: 'input', inputmode: 'decimal', autocomplete: 'off', placeholder: '100', value: e.value != null ? fmtIn(e.value) : '' });
    const valLbl = h('span');
    const freqSel = h('select', { class: 'input' }, ...Object.entries(FREQ).map(([k, l]) => h('option', { value: k }, l))); freqSel.value = st.freq;
    const startIn = h('input', { class: 'input', type: 'date', value: e.start || today, disabled: started });
    const endIn = h('input', { class: 'input', type: 'date', value: e.end || '' });
    const brokerSel = brokerSelect(st.broker);
    const feeInChk = h('input', { type: 'checkbox', class: 'switch', checked: st.feeIn, onchange: ev => { st.feeIn = ev.target.checked; upd(); } });
    const notifyChk = h('input', { type: 'checkbox', class: 'switch', checked: st.notify, onchange: ev => { st.notify = ev.target.checked; } });
    const feeRow = h('label', { class: 'set-row' }, h('div', { class: 'grow' }, h('div', { class: 'ttl' }, 'Comisión incluida en el importe'), h('div', { class: 'sub' }, 'Si está activo, de los 100 € se descuenta la comisión; si no, se suma aparte.')), feeInChk);
    const preview = h('div', { class: 'tx-sum' }), err = h('div', { class: 'form-err', hidden: true });
    const mark = () => { A.$$('button', modeSeg).forEach(b => b.classList.toggle('on', b.dataset.v === st.mode)); feeRow.hidden = st.mode !== 'amount'; };
    function upd() {
      valLbl.textContent = st.mode === 'amount' ? `Importe por compra (${csym(pfC())})` : 'Participaciones por compra';
      const plan = { freq: freqSel.value, start: startIn.value, end: endIn.value || null, last: e.last || null };
      const due = startIn.value ? P.planDates(plan, today) : [], next = startIn.value ? P.planNext(plan, today) : null, v = P.parseNum(valIn.value);
      preview.replaceChildren(h('span', null, due.length ? `Se anotarán ${due.length} compra${due.length > 1 ? 's' : ''} pendientes` : 'Próxima compra'),
        h('b', null, due.length ? `desde ${dmy(due[0])}` : (next ? dmy(next) : '—')),
        h('small', null, (v > 0 ? (st.mode === 'amount' ? money(v, pfC()) : A.fmt(v, 4) + ' uds.') + ' ' + FREQ_TXT[freqSel.value] + ' · ' : '') + 'Cada compra se anota con el precio de cierre de ese día (o del siguiente día de mercado), cuando ya ha cerrado.'));
    }
    [valIn, startIn, endIn].forEach(i => i.addEventListener('input', upd)); freqSel.addEventListener('change', upd);
    brokerSel.addEventListener('change', () => { st.broker = brokerSel.value; });
    function save() {
      const v = P.parseNum(valIn.value), bad = m => { err.textContent = m; err.hidden = false; err.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
      if (!st.s) return bad('Elige el valor que quieres comprar.');
      if (!(v > 0)) return bad(st.mode === 'amount' ? 'Escribe el importe de cada compra.' : 'Escribe cuántas participaciones comprar.');
      if (!startIn.value) return bad('Elige la fecha de la primera compra.');
      if (endIn.value && endIn.value < startIn.value) return bad('La fecha final es anterior a la de inicio.');
      const plan = { ...(edit || {}), id: edit?.id || A.uid(), pf: st.pf, s: st.s, name: st.name, mode: st.mode, value: v, freq: freqSel.value, start: startIn.value,
        end: endIn.value || null, last: edit?.last || null, broker: st.broker, feeIn: st.mode === 'amount' && st.feeIn, notify: st.notify, active: edit ? edit.active : true };
      S().plans = [...(S().plans || []).filter(p => p.id !== plan.id), plan]; S().invest.seg = st.pf; S().invest.broker = st.broker;
      A.save(); A.flush(); sheet.close(); A.emit('invest');
      A.toast(edit ? 'Plan actualizado' : '📅 Inversión periódica programada');
      A.plansRun().then(() => refresh());
    }
    async function remove() {
      const n = S().tx.filter(t => t.plan === e.id).length;
      let keep = true;
      if (n) {
        const choice = await new Promise(res => { let done = false; const sh = A.openSheet({ title: 'Borrar inversión periódica', onClose: () => !done && res(null), body: h('div', { class: 'pad col' },
          h('p', { class: 'muted' }, `Este plan ya ha anotado ${n} compra${n > 1 ? 's' : ''}. ¿Qué hacemos con ellas?`),
          h('button', { class: 'btn', onclick: () => { done = true; sh.close(); res('keep'); } }, 'Borrar el plan y mantener las compras'),
          h('button', { class: 'btn danger', onclick: () => { done = true; sh.close(); res('all'); } }, 'Borrar el plan y sus compras')) }); });
        if (!choice) return; keep = choice === 'keep';
      } else if (!await A.confirmSheet('Borrar inversión periódica', '¿Borrar este plan?')) return;
      S().plans = S().plans.filter(p => p.id !== e.id);
      if (keep) S().tx.forEach(t => { if (t.plan === e.id) delete t.plan; }); else S().tx = S().tx.filter(t => t.plan !== e.id);
      A.save(); A.flush(); sheet.close(); afterChange('Plan borrado');
    }
    const body = h('div', { class: 'pad col tx-form' },
      h('p', { class: 'muted small' }, 'Mr. Market no compra por ti: anota automáticamente cada compra programada para que veas su evolución. Si la fecha de inicio es pasada, rellena todas las compras desde entonces.'),
      h('div', null, h('div', { class: 'field-label' }, 'Cartera'), started ? h('div', { class: 'pill on' }, pfById(st.pf)?.name) : pfPicker(st, upd)), symBtn,
      h('div', null, h('div', { class: 'field-label' }, 'Tipo'), modeSeg),
      h('div', null, h('div', { class: 'field-label' }, valLbl), valIn),
      h('div', { class: 'row gap' }, h('div', { class: 'grow' }, h('div', { class: 'field-label' }, 'Frecuencia'), freqSel), h('div', { class: 'grow' }, h('div', { class: 'field-label' }, 'Primera compra'), startIn)),
      h('div', null, h('div', { class: 'field-label' }, 'Fecha final (opcional)'), endIn),
      h('div', null, h('div', { class: 'field-label' }, 'Entidad (comisiones estimadas)'), brokerSel), feeRow,
      A.notify?.available() ? h('label', { class: 'set-row' }, h('div', { class: 'grow' }, h('div', { class: 'ttl' }, 'Avisarme en el teléfono'), h('div', { class: 'sub' }, 'Notificación el día de cada compra (requiere «Notificaciones» activadas en Ajustes).')), notifyChk) : null,
      preview, err,
      h('div', { class: 'row gap' }, edit ? h('button', { class: 'btn danger', onclick: remove }, A.icon('trash')) : null, h('button', { class: 'btn primary grow', onclick: save }, edit ? 'Guardar cambios' : 'Programar')));
    const sheet = A.openSheet({ title: edit ? 'Inversión periódica' : 'Programar inversión periódica', body, cls: 'tall' });
    drawSym(); mark(); upd(); if (!edit) loadName();
  }
  A.openPlan = openPlan;

  // ======================= Producto manual =======================
  function openManual(o = {}) {
    const edit = o.edit, e = edit || {}, st = { pf: e.pf || o.pf || curPf().id };
    const mcur = () => e.cur || pfById(st.pf)?.cur || 'EUR';
    const name = h('input', { class: 'input', placeholder: 'Nombre (p. ej. Plan de pensiones)', value: e.name || '', maxlength: 40 });
    const date = h('input', { class: 'input', type: 'date', value: e.date || todayKey(), max: todayKey() });
    const inv = h('input', { class: 'input', inputmode: 'decimal', placeholder: '0,00', value: e.invested != null ? fmtIn(e.invested) : '' });
    const val = h('input', { class: 'input', inputmode: 'decimal', placeholder: '0,00', value: e.value != null ? fmtIn(e.value) : '' });
    const lInv = h('span'), lVal = h('span'), err = h('div', { class: 'form-err', hidden: true });
    const labels = () => { lInv.textContent = `Invertido (${csym(mcur())})`; lVal.textContent = `Valor actual (${csym(mcur())})`; };
    const save = () => {
      const i = P.parseNum(inv.value), v = P.parseNum(val.value), bad = m => { err.textContent = m; err.hidden = false; };
      if (!name.value.trim()) return bad('Ponle un nombre.'); if (!(i > 0)) return bad('Indica lo invertido.'); if (!(v >= 0)) return bad('Indica el valor actual.');
      if (!date.value || date.value > todayKey()) return bad('La fecha no puede ser futura.');
      const m = { id: edit?.id || A.uid(), pf: st.pf, name: name.value.trim(), date: date.value, invested: i, value: v, cur: mcur(), updated: todayKey() };
      S().manuals = [...S().manuals.filter(x => x.id !== m.id), m]; S().invest.seg = st.pf; A.save(); A.flush(); sheet.close(); afterChange('✓ Producto guardado');
    };
    const body = h('div', { class: 'pad col tx-form' }, h('p', { class: 'muted small' }, 'Para productos sin cotización diaria en Yahoo. Actualiza el valor actual cuando quieras: la cartera usará lo invertido hasta hoy y el valor que indiques.'),
      edit ? null : h('div', null, h('div', { class: 'field-label' }, 'Cartera'), pfPicker(st, labels)),
      h('div', null, h('div', { class: 'field-label' }, 'Nombre'), name), h('div', null, h('div', { class: 'field-label' }, 'Fecha de inicio'), date),
      h('div', { class: 'row gap' }, h('div', { class: 'grow' }, h('div', { class: 'field-label' }, lInv), inv), h('div', { class: 'grow' }, h('div', { class: 'field-label' }, lVal), val)),
      err, h('div', { class: 'row gap' }, edit ? h('button', { class: 'btn danger', onclick: async () => { if (await A.confirmSheet('Borrar producto', `¿Borrar «${e.name}»?`)) { S().manuals = S().manuals.filter(x => x.id !== e.id); A.save(); A.flush(); sheet.close(); afterChange('Producto borrado'); } } }, A.icon('trash')) : null,
        h('button', { class: 'btn primary grow', onclick: save }, 'Guardar')));
    const sheet = A.openSheet({ title: edit ? 'Editar producto' : 'Producto manual', body, cls: 'tall' });
    labels();
  }

  // ======================= Crear / editar cartera =======================
  function editPortfolio(p) {
    const isNew = !p, f = p ? { ...p } : { id: A.uid(), name: '', kind: 'real', cur: userCur(), icon: '💼' };
    const name = h('input', { class: 'input', value: f.name, placeholder: 'Nombre (p. ej. Broker USA, Fondos, Cripto)', maxlength: 28 });
    const curSel = h('select', { class: 'input' }, ...A.CURRENCIES.map(c => h('option', { value: c }, `${c} · ${csym(c)}`))); curSel.value = f.cur;
    const kindSeg = h('div', { class: 'seg full' }, ...[['real', '💼 Real'], ['exp', '🧪 Experimento']].map(([v, l]) => h('button', { 'data-v': v, onclick: () => { f.kind = v; markK(); } }, l)));
    const markK = () => A.$$('button', kindSeg).forEach(b => b.classList.toggle('on', b.dataset.v === f.kind));
    const icons = h('div', { class: 'emoji-grid' }, ...PF_ICONS.map(ic => h('button', { onclick: () => { f.icon = ic; A.$$('button', icons).forEach(b => b.classList.toggle('on', b.textContent === ic)); } }, ic)));
    A.$$('button', icons).forEach(b => b.classList.toggle('on', b.textContent === f.icon));
    const save = () => {
      f.name = name.value.trim() || (f.kind === 'exp' ? 'Experimento' : 'Mi cartera'); f.cur = curSel.value;
      if (isNew) S().portfolios.push(f); else Object.assign(p, f);
      S().invest.seg = f.id; A.save(); A.flush(); s.close(); afterChange(isNew ? '✓ Cartera creada' : 'Cartera actualizada');
    };
    const del = async () => {
      if (pfs().length < 2) return A.toast('Debe quedar al menos una cartera');
      const n = txsOf(p.id).length + manOf(p.id).length;
      if (!await A.confirmSheet('Borrar cartera', `¿Borrar «${p.name}»${n ? ` y sus ${n} operaciones/productos` : ''}? No se puede deshacer.`)) return;
      S().portfolios = pfs().filter(x => x.id !== p.id); S().tx = S().tx.filter(t => t.pf !== p.id); S().manuals = S().manuals.filter(m => m.pf !== p.id); S().plans = (S().plans || []).filter(x => x.pf !== p.id);
      S().invest.seg = pfs()[0].id; A.save(); A.flush(); s.close(); afterChange('Cartera borrada');
    };
    const s = A.openSheet({ title: isNew ? 'Nueva cartera' : 'Editar cartera', cls: 'tall', body: h('div', { class: 'pad col tx-form' },
      h('div', null, h('div', { class: 'field-label' }, 'Nombre'), name),
      h('div', null, h('div', { class: 'field-label' }, 'Tipo'), kindSeg, h('div', { class: 'hint left' }, 'Los experimentos son simulaciones: nunca se suman a tu patrimonio real.')),
      h('div', null, h('div', { class: 'field-label' }, 'Divisa de la cartera'), curSel, h('div', { class: 'hint left' }, `Todo se valorará en esta divisa. Al lado verás la conversión a tu divisa (${userCur()}, cámbiala en Ajustes).`)),
      h('div', null, h('div', { class: 'field-label' }, 'Icono'), icons),
      h('div', { class: 'row gap' }, !isNew ? h('button', { class: 'btn danger', onclick: del }, A.icon('trash')) : null, h('button', { class: 'btn primary grow', onclick: save }, isNew ? 'Crear cartera' : 'Guardar'))) });
    markK(); if (isNew) setTimeout(() => name.focus(), 250);
  }

  // ======================= Montaje =======================
  const V = A.views = A.views || {};
  V.invest = {
    mount(root) {
      el = root;
      subEl = h('div', { class: 'sub' });
      chipsEl = h('div', { class: 'folder-chips scroll' });
      overviewEl = h('div'); sumEl = h('div'); plansEl = h('div'); listEl = h('div', { class: 'stack' });
      const cv = h('div', { class: 'inv-chart' });
      const rg = h('div', { class: 'seg small' }, ...Object.keys(RANGES).map(k => h('button', { 'data-r': k, onclick: () => { rangeKey = k; S().invest.range = k; A.save(); if (lastRes) paintChart(lastRes); } }, k === 'MAX' ? 'Desde compra' : k)));
      chartCard = h('div', { class: 'card', hidden: true }, h('div', { class: 'row between center wrap gap' }, h('div', { class: 'card-title' }, 'Evolución'),
        h('div', { class: 'legend' }, h('i', { class: 'lg val' }), 'Valor', h('i', { class: 'lg inv' }), 'Invertido')), rg, cv);
      el.append(h('header', { class: 'topbar' }, h('div', { class: 'grow' }, h('h1', null, 'Inversiones'), subEl),
        h('button', { class: 'icon-btn', 'aria-label': 'Actualizar', title: 'Actualizar', onclick: () => { A.refreshNow(); A.plansRun(); refresh(); } }, A.icon('refresh')),
        A.settingsBtn(),
        h('button', { class: 'icon-btn add-btn', 'aria-label': 'Añadir', title: 'Añadir', onclick: () => A.menu('Añadir a ' + curPf().name, [
          { icon: 'plus', label: 'Compra o venta', fn: () => openTx({ pf: curPf().id }) },
          { emoji: '📅', label: 'Inversión periódica', fn: () => openPlan({ pf: curPf().id }) },
          { emoji: '✍', label: 'Producto sin cotización', fn: () => openManual({ pf: curPf().id }) },
          { icon: 'wallet', label: 'Nueva cartera', fn: () => editPortfolio(null) }]) }, A.icon('plus'))),
        h('div', { class: 'scroll-area' }, chipsEl, h('div', { class: 'content-col' }, overviewEl, sumEl, plansEl, chartCard, listEl),
          h('p', { class: 'hint' }, 'Mantén pulsada una cartera para editarla o cambiar su divisa.')));
      V.invest._chartHost = cv;
      A.on('quotes', repaint);
      A.on('theme', () => { if (chart) applyChartTheme(); if (lastRes) paintChart(lastRes); });
      A.on('settings', () => { if (el.classList.contains('on')) refresh(); });
    },
    show() { if (!chart) makeChart(); refresh(); A.plansRun(); },
    openFirst(sym) { const r = lastRes?.positions.find(x => !x.manual && (!sym || x.s === sym)); if (r) openPosition(r.s); },
    debugAdd() { openTx({ pf: curPf().id, s: 'AAPL' }); },
    symbols() { return [...new Set(txsOf(curPf().id).map(t => t.s))]; },
  };

  function applyChartTheme() { const c = A.colors(); chart.applyOptions({ layout: { textColor: c.mut }, grid: { horzLines: { color: c.grid } } }); }
  function makeChart() {
    const c = A.colors();
    chart = LightweightCharts.createChart(V.invest._chartHost, {
      autoSize: true, layout: { attributionLogo: false, background: { type: 'solid', color: 'transparent' }, textColor: c.mut, fontFamily: 'inherit', fontSize: 11 },
      grid: { vertLines: { visible: false }, horzLines: { color: c.grid, visible: A.state.settings.grid } },
      rightPriceScale: { borderVisible: false }, timeScale: { borderVisible: false, rightOffset: 2, fixLeftEdge: true, fixRightEdge: true },
      handleScroll: { vertTouchDrag: false }, localization: { locale: 'es-ES', priceFormatter: p => A.fmt(p, 0) },
    });
    valSeries = chart.addAreaSeries({ lineWidth: 2, priceLineVisible: false });
    invSeries = chart.addLineSeries({ lineWidth: 1.5, lineStyle: 2, priceLineVisible: false, lastValueVisible: false });
  }

  // Planes: al arrancar y al volver a la app (se anotan las compras pendientes)
  setTimeout(() => A.plansRun(), 2500);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) A.plansRun(); });
})();
