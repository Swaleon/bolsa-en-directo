/* Cálculo de carteras (funciones puras, sin DOM): se puede probar en node con tools/test-pcalc.js */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PCalc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const DAY = 86400;
  const dayKey = ts => new Date(ts * 1000).toISOString().slice(0, 10);
  const keyToTs = k => Date.parse(k + 'T00:00:00Z') / 1000;
  const addDays = (k, n) => dayKey(keyToTs(k) + n * DAY);

  // Acepta "12,5", "1.234,56", "1,234.56", "1234.5", "1 234,5", "€ 12,5"
  function parseNum(s) {
    if (typeof s === 'number') return s;
    s = String(s ?? '').trim().replace(/[\s€$£%]/g, '');
    if (!s || !/^[+-]?[\d.,]+$/.test(s)) return NaN;
    const c = s.lastIndexOf(','), d = s.lastIndexOf('.');
    if (c >= 0 && d >= 0) { // el último separador es el decimal
      const dec = c > d ? ',' : '.', thou = dec === ',' ? '.' : ',';
      s = s.split(thou).join('').replace(dec, '.');
    } else if (c >= 0) {
      s = (s.match(/,/g).length > 1 ? s.split(',').join('') : s.replace(',', '.'));
    } else if (d >= 0 && s.match(/\./g).length > 1) s = s.split('.').join('');
    const n = Number(s);
    return isFinite(n) ? n : NaN;
  }

  // Serie diaria: { k:[claves 'YYYY-MM-DD' ordenadas], v:[valores] }
  const makeSeries = (bars, div = 1) => ({ k: bars.map(b => b.key), v: bars.map(b => b.close / div) });
  // Último valor con clave <= key (relleno hacia delante en fines de semana y festivos); antes del primero: el primero
  function at(series, key, clampFirst = true) {
    if (!series || !series.k.length) return null;
    let lo = 0, hi = series.k.length - 1, r = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (series.k[m] <= key) { r = m; lo = m + 1; } else hi = m - 1; }
    if (r < 0) return clampFirst ? series.v[0] : null;
    return series.v[r];
  }
  function atBefore(series, key) { // último valor estrictamente anterior a key
    if (!series) return null;
    let r = -1; for (let i = series.k.length - 1; i >= 0; i--) if (series.k[i] < key) { r = i; break; }
    return r < 0 ? null : series.v[r];
  }
  // Tipo de cambio from→to en una fecha. fxs = { 'USDEUR=X': series, ... }
  function fxRate(fxs, from, to, key) {
    if (!from || !to || from === to) return 1;
    const dir = fxs[from + to + '=X'], inv = fxs[to + from + '=X'];
    let v = at(dir, key); if (v) return v;
    v = at(inv, key); if (v) return 1 / v;
    return null;
  }

  // ---------- Comisiones orientativas por entidad (editables en la app) ----------
  // pct = % sobre importe, min = mínimo por operación, fix = fija, fx = % por cambio de divisa,
  // fund = % en fondos, cust = custodia anual % (aprox.). Son estimaciones: cada usuario debe revisar su tarifa real.
  const BROKERS = {
    none:   { name: 'Sin comisiones / experimento', pct: 0, min: 0, fix: 0, fx: 0, fund: 0, cust: 0 },
    ibkr:   { name: 'Interactive Brokers', pct: 0.05, min: 1.25, fix: 0, fx: 0.003, fund: 0, cust: 0 },
    degiro: { name: 'DEGIRO', pct: 0, min: 0, fix: 2, fx: 0.25, fund: 0, cust: 0 },
    tr:     { name: 'Trade Republic', pct: 0, min: 0, fix: 1, fx: 0, fund: 0, cust: 0 },
    myinv:  { name: 'MyInvestor', pct: 0.12, min: 3, fix: 0, fx: 0.5, fund: 0, cust: 0 },
    xtb:    { name: 'XTB', pct: 0, min: 0, fix: 0, fx: 0.5, fund: 0, cust: 0 },
    revolut:{ name: 'Revolut', pct: 0.25, min: 1, fix: 0, fx: 0.5, fund: 0, cust: 0 },
    r4:     { name: 'Renta 4', pct: 0.2, min: 6, fix: 0, fx: 0.5, fund: 0, cust: 0.2 },
    san:    { name: 'Banco Santander', pct: 0.35, min: 9, fix: 0, fx: 1, fund: 0, cust: 0.2 },
    bbva:   { name: 'BBVA', pct: 0.45, min: 12, fix: 0, fx: 1, fund: 0, cust: 0.2 },
    caixa:  { name: 'CaixaBank', pct: 0.4, min: 12, fix: 0, fx: 1, fund: 0, cust: 0.2 },
    bkt:    { name: 'Bankinter', pct: 0.4, min: 12, fix: 0, fx: 1, fund: 0, cust: 0.2 },
    binance:{ name: 'Binance', pct: 0.1, min: 0, fix: 0, fx: 0, fund: 0, cust: 0 },
    coinbase:{ name: 'Coinbase', pct: 1.49, min: 0, fix: 0, fx: 0, fund: 0, cust: 0 },
    otro:   { name: 'Otra entidad (manual)', pct: 0, min: 0, fix: 0, fx: 0, fund: 0, cust: 0 },
  };
  // Comisión estimada de una operación. amount en moneda base; cross = el activo cotiza en otra divisa; type = tipo Yahoo
  function estimateFee(brokerKey, amount, { cross = false, isFund = false } = {}) {
    const b = BROKERS[brokerKey]; if (!b || !(amount > 0)) return 0;
    if (isFund) return amount * b.fund / 100;
    return Math.max(b.min, amount * b.pct / 100) + b.fix + (cross ? amount * b.fx / 100 : 0);
  }

  const sortTx = txs => [...txs].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.type === 'buy' ? -1 : 1) - (b.type === 'buy' ? -1 : 1) || (a.id < b.id ? -1 : 1));

  // Comprueba que ninguna venta supere lo que se tenía en esa fecha. Devuelve [{id, msg}]
  function validate(txs) {
    const held = {}, errs = [];
    for (const t of sortTx(txs)) {
      held[t.s] = held[t.s] || 0;
      if (t.type === 'buy') held[t.s] += t.qty;
      else { if (t.qty > held[t.s] + 1e-9) errs.push({ id: t.id, msg: `Vendes ${t.qty} pero solo tenías ${+held[t.s].toFixed(6)}` }); held[t.s] = Math.max(0, held[t.s] - t.qty); }
    }
    return errs;
  }

  /* Construye la cartera.
     txs: transacciones { id, s, type, date, qty, price, fee, feeCur, total, broker, cust }
     assets: { SYM: { cur, series, name, type } }  (precios ya en moneda "grande": GBp→GBP)
     fxs: series de divisas; base: 'EUR'; today: 'YYYY-MM-DD'; live: { SYM: precio actual en moneda del activo } */
  function build({ txs, manuals = [], assets, fxs, base, today, live = {}, feeFn }) {
    const sorted = sortTx(txs), bySym = {};
    const warnings = new Set();
    const fx = (cur, key) => { const r = fxRate(fxs, cur, base, key); if (r == null) { warnings.add(cur); return 1; } return r; };
    for (const t of sorted) (bySym[t.s] = bySym[t.s] || []).push(t);

    const positions = [];
    let realizedAll = 0, feesAll = 0;
    for (const s in bySym) {
      const a = assets[s] || {}, cur = a.cur || base;
      let qty = 0, cost = 0, costAsset = 0, realized = 0, fees = 0, custW = 0, custC = 0, lastBroker = 'none';
      const steps = [];
      for (const t of bySym[s]) {
        const gross = t.qty * t.price;                                  // moneda del activo
        const grossBase = gross * fx(cur, t.date);
        const feeBase = (t.fee || 0) * (t.feeCur && t.feeCur !== base ? fx(t.feeCur, t.date) : 1);
        if (t.type === 'buy') {
          const totB = t.total != null ? t.total * (t.totalCur && t.totalCur !== base ? fx(t.totalCur, t.date) : 1) : null;
          const c = totB != null ? totB : grossBase + feeBase;
          qty += t.qty; cost += c; costAsset += gross; fees += t.total != null ? 0 : feeBase;
          custW += (t.cust || 0) * c; custC += c; lastBroker = t.broker || lastBroker;
        } else {
          const totB = t.total != null ? t.total * (t.totalCur && t.totalCur !== base ? fx(t.totalCur, t.date) : 1) : null;
          const proceeds = totB != null ? totB : grossBase - feeBase;
          const q = Math.min(t.qty, qty), avg = qty > 0 ? cost / qty : 0, avgA = qty > 0 ? costAsset / qty : 0;
          realized += proceeds - avg * q; cost -= avg * q; costAsset -= avgA * q; qty -= q; fees += t.total != null ? 0 : feeBase;
        }
        steps.push({ key: t.date, qty, cost });
      }
      realizedAll += realized; feesAll += fees;
      const price = live[s] ?? at(a.series, today);
      const fxNow = fx(cur, today);
      const prev = atBefore(a.series, today);
      const value = price != null ? qty * price * fxNow : cost;
      positions.push({
        s, name: a.name || s, cur, type: a.type, qty, cost, avgBase: qty > 0 ? cost / qty : 0, avgAsset: qty > 0 ? costAsset / qty : 0,
        price, value, unreal: value - cost, pct: cost > 0 ? (value - cost) / cost * 100 : null, realized, fees,
        dayChg: price != null && prev != null && qty > 0 ? qty * (price - prev) * fxNow : 0,
        broker: lastBroker, custPct: custC > 0 ? custW / custC : 0, steps, open: qty > 1e-9,
      });
    }
    // Productos manuales: valor = lo invertido hasta hoy; hoy = valor actual indicado
    // (cada producto manual guarda su divisa: lo invertido se convierte al cambio de su fecha; el valor, al de hoy)
    const mm = manuals.map(m => ({ ...m, inv: m.invested * fx(m.cur || base, m.date), val: m.value * fx(m.cur || base, today) }));
    const man = mm.map(m => ({ s: 'manual:' + m.id, manual: true, id: m.id, name: m.name, cost: m.inv, value: m.val, unreal: m.val - m.inv,
      pct: m.inv > 0 ? (m.val - m.inv) / m.inv * 100 : null, date: m.date, qty: 1, realized: 0, fees: 0, dayChg: 0, open: true, custPct: 0 }));

    // Serie diaria de valor e invertido
    const firstKey = [...sorted.map(t => t.date), ...manuals.map(m => m.date)].sort()[0];
    const series = []; let custody = 0;
    if (firstKey) {
      const ptr = {}; positions.forEach(p => ptr[p.s] = -1);
      for (let k = firstKey; k <= today; k = addDays(k, 1)) {
        let value = 0, invested = 0;
        for (const p of positions) {
          while (ptr[p.s] + 1 < p.steps.length && p.steps[ptr[p.s] + 1].key <= k) ptr[p.s]++;
          const st = ptr[p.s] >= 0 ? p.steps[ptr[p.s]] : null; if (!st || st.qty < 1e-9) continue;
          const a = assets[p.s] || {};
          const pr = k === today && live[p.s] != null ? live[p.s] : at(a.series, k, false);
          const v = pr != null ? st.qty * pr * fx(p.cur, k) : st.cost;
          value += v; invested += st.cost;
          if (p.custPct) custody += v * p.custPct / 36500;
        }
        for (const m of mm) if (m.date <= k) { invested += m.inv; value += k === today ? m.val : m.inv; }
        series.push({ key: k, value, invested });
      }
    }
    const all = [...positions.filter(p => p.open), ...man];
    const value = all.reduce((x, p) => x + p.value, 0), cost = all.reduce((x, p) => x + p.cost, 0);
    let sellFees = 0;
    if (feeFn) for (const p of positions) if (p.open) sellFees += feeFn(p);
    const unreal = value - cost;
    return {
      positions: all.sort((a, b) => b.value - a.value), closed: positions.filter(p => !p.open && p.realized !== 0), series, warnings: [...warnings],
      totals: { value, cost, unreal, pct: cost > 0 ? unreal / cost * 100 : null, realized: realizedAll, fees: feesAll, custody, sellFees,
        net: value - sellFees - custody, total: unreal + realizedAll - custody, day: all.reduce((x, p) => x + (p.dayChg || 0), 0) },
    };
  }

  // Mueve un elemento de una posición a otra (reordenar listas)
  function moveItem(arr, from, to) {
    if (from === to || from < 0 || to < 0 || from >= arr.length || to >= arr.length) return arr;
    const [x] = arr.splice(from, 1); arr.splice(to, 0, x); return arr;
  }

  // ---------- Inversiones periódicas ----------
  const daysInMonth = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); // m: 0-11
  const ymd = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  /* Fechas programadas de un plan, posteriores a plan.last (o desde plan.start incluida si no hay last) y hasta upTo incluida.
     freq: weekly | biweekly | monthly | quarterly | yearly. En los mensuales se usa el día de start (31 → último día del mes). */
  function planDates(plan, upTo, max = 600) {
    const out = [], start = plan.start; if (!start || start > upTo) return out;
    const end = plan.end && plan.end < upTo ? plan.end : upTo;
    const after = d => (plan.last ? d > plan.last : d >= start) && d <= end;
    if (plan.freq === 'weekly' || plan.freq === 'biweekly') {
      const step = plan.freq === 'weekly' ? 7 : 14;
      for (let d = start; d <= end && out.length < max; d = addDays(d, step)) if (after(d)) out.push(d);
      return out;
    }
    const months = { monthly: 1, quarterly: 3, yearly: 12 }[plan.freq] || 1;
    const [y0, m0, d0] = start.split('-').map(Number);
    for (let i = 0; out.length < max; i++) {
      const mi = (m0 - 1) + i * months, y = y0 + Math.floor(mi / 12), m = mi % 12;
      const d = ymd(y, m, Math.min(d0, daysInMonth(y, m)));
      if (d > end) break;
      if (after(d)) out.push(d);
    }
    return out;
  }
  // Primera fecha programada después de hoy (para mostrar «Próxima: …» y avisos)
  function planNext(plan, today) {
    const p = { ...plan, last: plan.last && plan.last > today ? plan.last : today, end: plan.end };
    const far = addDays(today, 400), list = planDates(p, far, 1);
    return list[0] || null;
  }
  /* Compra de un plan en una fecha: precio del primer cierre en o después de la fecha programada, siempre que ese día ya haya cerrado (key < today).
     bars: [{key, close}] en la moneda del activo; fx = cambio activo→moneda de la cartera ese día.
     mode 'amount': value en moneda de la cartera → participaciones = value / (precio·fx). mode 'qty': value = participaciones. */
  function planBuy(plan, bars, dueKey, today, fx = 1) {
    const b = bars.find(x => x.key >= dueKey);
    if (!b || b.key >= today || !(b.close > 0)) return null; // aún no hay cierre de ese día
    const qty = plan.mode === 'qty' ? plan.value : plan.value / (b.close * fx);
    if (!(qty > 0) || !isFinite(qty)) return null;
    return { date: b.key, price: b.close, qty: plan.mode === 'qty' ? qty : +qty.toFixed(8) };
  }

  // ---------- Alertas ----------
  /* Evalúa una alerta. quote = { price, prev } (en la unidad de la cotización; GBp en .L), avg = precio medio en moneda del activo (GBP).
     a.div convierte medio/referencia a la unidad de la cotización (100 para peniques).
     Tipos: price (precio absoluto) | day (% del día) | from (% desde el precio al crear) | avg (% sobre tu precio medio). */
  function evalAlert(a, quote, avg) {
    const up = a.op !== '<', div = a.div || 1, type = a.type || 'price', price = quote?.price;
    let target = null, pctNow = null;
    if (type === 'price') target = a.price;
    else if (type === 'from') target = a.ref != null ? a.ref * (1 + (up ? 1 : -1) * a.pct / 100) : null;
    else if (type === 'avg') target = avg > 0 ? avg * div * (1 + (up ? 1 : -1) * a.pct / 100) : null;
    if (type === 'day') {
      if (price == null || !(quote?.prev > 0)) return { hit: false, target: null, pctNow: null };
      pctNow = (price - quote.prev) / quote.prev * 100;
      return { hit: up ? pctNow >= a.pct : pctNow <= -a.pct, target: quote.prev * (1 + (up ? 1 : -1) * a.pct / 100), pctNow };
    }
    if (target == null || price == null) return { hit: false, target, pctNow: null };
    return { hit: up ? price >= target : price <= target, target, dist: (target - price) / price * 100 };
  }

  return { planDates, planNext, planBuy, evalAlert, daysInMonth,
    DAY, dayKey, keyToTs, addDays, parseNum, makeSeries, at, atBefore, fxRate, BROKERS, estimateFee, sortTx, validate, build, moveItem };
});
