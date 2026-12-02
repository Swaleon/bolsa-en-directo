// Pruebas del módulo de cálculo.  Uso: node tools/test-pcalc.js
const P = require('../www/js/pcalc.js');
let fail = 0;
const eq = (name, got, want, tol = 1e-6) => {
  const ok = typeof want === 'number' ? Math.abs(got - want) <= tol : JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { fail++; console.log('FALLO', name, 'obtenido', got, 'esperado', want); } else console.log('ok   ', name);
};

// ---- parseNum
eq('12,5', P.parseNum('12,5'), 12.5); eq('1.234,56', P.parseNum('1.234,56'), 1234.56); eq('1,234.56', P.parseNum('1,234.56'), 1234.56);
eq('1234.5', P.parseNum('1234.5'), 1234.5); eq('1 234,5', P.parseNum('1 234,5'), 1234.5); eq('1.234.567', P.parseNum('1.234.567'), 1234567);
eq('€ 12,50', P.parseNum('€ 12,50'), 12.5); eq('vacío', Number.isNaN(P.parseNum('')), true); eq('texto', Number.isNaN(P.parseNum('abc')), true);

// ---- series
const bars = [['2024-01-02', 10], ['2024-01-03', 11], ['2024-01-05', 13]].map(([key, close]) => ({ key, close }));
const s = P.makeSeries(bars);
eq('at exacto', P.at(s, '2024-01-03'), 11); eq('at fin de semana (relleno)', P.at(s, '2024-01-04'), 11); eq('at antes del primero (clamp)', P.at(s, '2023-12-01'), 10);
eq('at antes sin clamp', P.at(s, '2023-12-01', false), null); eq('atBefore', P.atBefore(s, '2024-01-05'), 11);
eq('pence', P.makeSeries([{ key: '2024-01-02', close: 104 }], 100).v[0], 1.04);

// ---- fx
const fxs = { 'USDEUR=X': P.makeSeries([{ key: '2024-01-01', close: 0.9 }, { key: '2024-01-04', close: 0.8 }]) };
eq('fx directo', P.fxRate(fxs, 'USD', 'EUR', '2024-01-02'), 0.9); eq('fx inverso', P.fxRate(fxs, 'EUR', 'USD', '2024-01-05'), 1 / 0.8);
eq('fx misma moneda', P.fxRate(fxs, 'EUR', 'EUR', '2024-01-02'), 1); eq('fx desconocido', P.fxRate(fxs, 'JPY', 'EUR', '2024-01-02'), null);

// ---- comisiones
eq('fee mínimo', P.estimateFee('san', 1000), 9); eq('fee %', P.estimateFee('san', 10000), 35);
eq('fee fija', P.estimateFee('tr', 5000), 1); eq('fee con divisa', P.estimateFee('degiro', 1000, { cross: true }), 2 + 2.5);
eq('fee fondo', P.estimateFee('san', 1000, { isFund: true }), 0); eq('fee 0 importe', P.estimateFee('san', 0), 0);

// ---- cartera: compra, compra, venta parcial
const assets = { AAA: { cur: 'EUR', name: 'Alfa', series: P.makeSeries([{ key: '2024-01-02', close: 10 }, { key: '2024-01-10', close: 12 }, { key: '2024-01-20', close: 15 }]) } };
const txs = [
  { id: 'a', s: 'AAA', type: 'buy', date: '2024-01-02', qty: 10, price: 10, fee: 1, feeCur: 'EUR' },   // coste 101
  { id: 'b', s: 'AAA', type: 'buy', date: '2024-01-10', qty: 10, price: 12, fee: 0, feeCur: 'EUR' },   // coste 120  => 20 u, 221, medio 11.05
  { id: 'c', s: 'AAA', type: 'sell', date: '2024-01-15', qty: 5, price: 14, fee: 1, feeCur: 'EUR' },   // cobra 69; coste 55.25; realizada 13.75
];
let r = P.build({ txs, assets, fxs: {}, base: 'EUR', today: '2024-01-20' });
const p = r.positions[0];
eq('cantidad', p.qty, 15); eq('coste restante', p.cost, 221 - 55.25); eq('precio medio', p.avgBase, 11.05); eq('realizada', p.realized, 69 - 55.25);
eq('valor a mercado', p.value, 15 * 15); eq('latente', p.unreal, 225 - 165.75); eq('comisiones', p.fees, 2);
eq('serie: primer día', r.series[0].value, 100); eq('serie: primer día invertido', r.series[0].invested, 101);
eq('serie: día 15 (tras vender)', r.series.find(x => x.key === '2024-01-15').value, 15 * 12); eq('serie: último', r.series.at(-1).value, 225);
eq('serie: nº de días', r.series.length, 19);
eq('precio en vivo', P.build({ txs, assets, fxs: {}, base: 'EUR', today: '2024-01-20', live: { AAA: 20 } }).totals.value, 300);
eq('validate ok', P.validate(txs).length, 0);
eq('validate venta de más', P.validate([...txs, { id: 'd', s: 'AAA', type: 'sell', date: '2024-01-16', qty: 99, price: 1 }]).length, 1);
eq('validate venta antes de comprar', P.validate([{ id: 'x', s: 'AAA', type: 'sell', date: '2024-01-01', qty: 1, price: 1 }, txs[0]]).length, 1);

// ---- divisas: compra en USD con tipo de cambio de ese día
const assetsUsd = { BBB: { cur: 'USD', series: P.makeSeries([{ key: '2024-01-02', close: 100 }, { key: '2024-01-05', close: 120 }]) } };
r = P.build({ txs: [{ id: 'u', s: 'BBB', type: 'buy', date: '2024-01-02', qty: 2, price: 100, fee: 0 }], assets: assetsUsd, fxs, base: 'EUR', today: '2024-01-05' });
eq('coste USD→EUR al cambio de compra', r.positions[0].cost, 200 * 0.9); eq('valor al cambio de hoy', r.positions[0].value, 240 * 0.8);
eq('sin cambio disponible: aviso', P.build({ txs: [{ id: 'u', s: 'BBB', type: 'buy', date: '2024-01-02', qty: 1, price: 1 }], assets: assetsUsd, fxs: {}, base: 'EUR', today: '2024-01-05' }).warnings[0], 'USD');
// importe total cobrado por el bróker
r = P.build({ txs: [{ id: 'u', s: 'AAA', type: 'buy', date: '2024-01-02', qty: 10, price: 10, fee: 5, total: 107.3 }], assets, fxs: {}, base: 'EUR', today: '2024-01-20' });
eq('importe total manual', r.positions[0].cost, 107.3);
// custodia y valor neto
r = P.build({ txs: [{ id: 'k', s: 'AAA', type: 'buy', date: '2024-01-02', qty: 10, price: 10, fee: 0, cust: 0.36 }], assets, fxs: {}, base: 'EUR', today: '2024-01-20', feeFn: () => 10 });
eq('custodia acumulada > 0', r.totals.custody > 0, true); eq('neto = valor - venta - custodia', r.totals.net, r.totals.value - 10 - r.totals.custody);
// manuales
r = P.build({ txs: [], manuals: [{ id: 'm1', name: 'Plan', date: '2024-01-05', invested: 1000, value: 1100 }], assets: {}, fxs: {}, base: 'EUR', today: '2024-01-07' });
eq('manual: total', r.totals.value, 1100); eq('manual: serie día 1', r.series[0].value, 1000); eq('manual: serie hoy', r.series.at(-1).value, 1100);
// posición cerrada
r = P.build({ txs: [{ id: '1', s: 'AAA', type: 'buy', date: '2024-01-02', qty: 1, price: 10 }, { id: '2', s: 'AAA', type: 'sell', date: '2024-01-10', qty: 1, price: 12 }], assets, fxs: {}, base: 'EUR', today: '2024-01-20' });
eq('cerrada: sin posiciones abiertas', r.positions.length, 0); eq('cerrada: realizada', r.totals.realized, 2); eq('cerrada: aparece en cerradas', r.closed.length, 1);

// ---- moneda base USD con comisión y producto manual en EUR
const fxEU = { 'EURUSD=X': P.makeSeries([{ key: '2024-01-01', close: 1.1 }]) };
const aUsd = { AAA: { cur: 'USD', series: P.makeSeries([{ key: '2024-01-02', close: 10 }, { key: '2024-01-20', close: 12 }]) } };
r = P.build({ txs: [{ id: 'f', s: 'AAA', type: 'buy', date: '2024-01-02', qty: 10, price: 10, fee: 5, feeCur: 'EUR' }], manuals: [{ id: 'm', name: 'Plan', date: '2024-01-03', invested: 1000, value: 1200, cur: 'EUR' }], assets: aUsd, fxs: fxEU, base: 'USD', today: '2024-01-20' });
eq('base USD: coste con comisión EUR convertida', r.positions.find(p => !p.manual).cost, 100 + 5 * 1.1); eq('base USD: manual EUR invertido', r.positions.find(p => p.manual).cost, 1100); eq('base USD: manual EUR valor hoy', r.positions.find(p => p.manual).value, 1320);
eq('base USD: valor total', r.totals.value, 120 + 1320);
// importe total cobrado en otra divisa
r = P.build({ txs: [{ id: 't', s: 'AAA', type: 'buy', date: '2024-01-02', qty: 10, price: 10, fee: 0, total: 100, totalCur: 'EUR' }], assets: aUsd, fxs: fxEU, base: 'USD', today: '2024-01-20' });
eq('importe total en EUR con base USD', r.positions[0].cost, 110);

// ---- planes periódicos
eq('mensual día 31 → fin de mes (feb)', P.planDates({ freq: 'monthly', start: '2024-01-31' }, '2024-04-30'), ['2024-01-31', '2024-02-29', '2024-03-31', '2024-04-30']);
eq('mensual con last (no repite)', P.planDates({ freq: 'monthly', start: '2024-01-15', last: '2024-02-15' }, '2024-04-20'), ['2024-03-15', '2024-04-15']);
eq('semanal', P.planDates({ freq: 'weekly', start: '2024-01-01' }, '2024-01-22'), ['2024-01-01', '2024-01-08', '2024-01-15', '2024-01-22']);
eq('quincenal', P.planDates({ freq: 'biweekly', start: '2024-01-01' }, '2024-01-31'), ['2024-01-01', '2024-01-15', '2024-01-29']);
eq('trimestral', P.planDates({ freq: 'quarterly', start: '2024-01-10' }, '2024-12-31'), ['2024-01-10', '2024-04-10', '2024-07-10', '2024-10-10']);
eq('anual', P.planDates({ freq: 'yearly', start: '2022-02-29'.replace('29', '28') }, '2024-03-01'), ['2022-02-28', '2023-02-28', '2024-02-28']);
eq('inicio futuro: nada', P.planDates({ freq: 'monthly', start: '2030-01-01' }, '2024-01-01'), []);
eq('fecha fin respetada', P.planDates({ freq: 'monthly', start: '2024-01-05', end: '2024-02-10' }, '2024-06-01'), ['2024-01-05', '2024-02-05']);
eq('próxima fecha', P.planNext({ freq: 'monthly', start: '2024-01-05', last: '2024-03-05' }, '2024-03-20'), '2024-04-05');
const pb = [{ key: '2024-01-05', close: 50 }, { key: '2024-01-08', close: 40 }, { key: '2024-01-09', close: 41 }];
eq('compra: festivo → siguiente cierre', P.planBuy({ mode: 'amount', value: 100 }, pb, '2024-01-06', '2024-02-01').date, '2024-01-08');
eq('compra: importe → participaciones', P.planBuy({ mode: 'amount', value: 100 }, pb, '2024-01-06', '2024-02-01').qty, 2.5);
eq('compra: importe con divisa', P.planBuy({ mode: 'amount', value: 100 }, pb, '2024-01-05', '2024-02-01', 0.5).qty, 4);
eq('compra: cantidad fija', P.planBuy({ mode: 'qty', value: 3 }, pb, '2024-01-05', '2024-02-01').qty, 3);
eq('compra: día aún sin cerrar → espera', P.planBuy({ mode: 'qty', value: 3 }, pb, '2024-01-09', '2024-01-09'), null);
eq('compra: sin datos futuros → espera', P.planBuy({ mode: 'qty', value: 3 }, pb, '2024-01-20', '2024-02-01'), null);

// ---- alertas
eq('alerta precio sube', P.evalAlert({ type: 'price', op: '>', price: 100 }, { price: 101 }).hit, true);
eq('alerta precio baja no', P.evalAlert({ op: '<', price: 100 }, { price: 101 }).hit, false);
eq('alerta % día sube', P.evalAlert({ type: 'day', op: '>', pct: 5 }, { price: 106, prev: 100 }).hit, true);
eq('alerta % día baja', P.evalAlert({ type: 'day', op: '<', pct: 5 }, { price: 94, prev: 100 }).hit, true);
eq('alerta % día baja no', P.evalAlert({ type: 'day', op: '<', pct: 5 }, { price: 96, prev: 100 }).hit, false);
eq('alerta desde creación −10 %: objetivo', P.evalAlert({ type: 'from', op: '<', pct: 10, ref: 200 }, { price: 185 }).target, 180);
eq('alerta desde creación −10 %: dispara', P.evalAlert({ type: 'from', op: '<', pct: 10, ref: 200 }, { price: 179 }).hit, true);
eq('alerta sobre precio medio +20 %', P.evalAlert({ type: 'avg', op: '>', pct: 20 }, { price: 121 }, 100).hit, true);
eq('alerta medio en libras vs cotización en peniques', P.evalAlert({ type: 'avg', op: '>', pct: 20, div: 100 }, { price: 121 }, 1).hit, true);
eq('alerta medio sin posición: no dispara', P.evalAlert({ type: 'avg', op: '>', pct: 20 }, { price: 121 }, 0).hit, false);
eq('alerta sin precio: no dispara', P.evalAlert({ type: 'price', op: '>', price: 1 }, {}).hit, false);

// ---- reordenar
eq('mover 0→2', P.moveItem([1, 2, 3, 4], 0, 2), [2, 3, 1, 4]); eq('mover 3→0', P.moveItem([1, 2, 3, 4], 3, 0), [4, 1, 2, 3]);
eq('mover igual', P.moveItem([1, 2, 3], 1, 1), [1, 2, 3]); eq('mover fuera de rango', P.moveItem([1, 2, 3], 0, 9), [1, 2, 3]);

console.log(fail ? `\n${fail} FALLOS` : '\nTodo correcto'); process.exit(fail ? 1 : 0);
