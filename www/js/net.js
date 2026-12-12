/* Red: un único transporte (Electron IPC → HTTP nativo de Capacitor → fetch) y parseo de Yahoo. */
(() => {
  const A = App;
  // Yahoo devuelve 429 a los User-Agent de Android (Dalvik/WebView): nos identificamos como navegador de escritorio.
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
  const headers = { 'User-Agent': UA, 'Accept': 'application/json' };
  const inApp = location.hostname === 'localhost' && location.protocol === 'https:'; // origen de Capacitor en Android
  const nativeGet = opts => {
    const C = window.Capacitor;
    if (C?.Plugins?.CapacitorHttp?.request) return C.Plugins.CapacitorHttp.request(opts);
    if (C?.nativePromise) return C.nativePromise('CapacitorHttp', 'request', opts);
    return null;
  };
  const httpErr = s => Object.assign(new Error(s === 429 ? 'Demasiadas peticiones (429)' : 'HTTP ' + s), { status: s });

  // Ninguna petición puede quedarse colgada ocupando un hueco: a los 15 s se da por fallida.
  const withTimeout = (p, ms = 15000) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('Tiempo de espera agotado')), ms))]);
  const get = url => withTimeout(getRaw(url));
  async function getRaw(url) {
    if (window.electronNet) {
      const r = await window.electronNet.get(url);
      if (r.status < 200 || r.status >= 300) throw r.status ? httpErr(r.status) : new Error(r.error || 'Sin conexión');
      return r.data;
    }
    // Petición nativa explícita (sin CORS); fuera de Android cae a fetch normal.
    const p = nativeGet({ url, method: 'GET', headers, responseType: 'json', connectTimeout: 8000, readTimeout: 12000 });
    if (p) {
      const r = await p;
      if (r.status < 200 || r.status >= 300) throw httpErr(r.status);
      return typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
    }
    if (inApp) throw new Error('Puente nativo de Capacitor no disponible');
    const r = await fetch(url, { headers, signal: AbortSignal.timeout?.(15000) });
    if (!r.ok) throw httpErr(r.status);
    return r.json();
  }

  // Control de ritmo: ante un 429 se duplica el intervalo de refresco (hasta x8) y se avisa.
  const net = A.net = { backoff: 1, paused: false, lastOk: 0, calls: 0 };
  // Como mucho 4 peticiones simultáneas: evita ráfagas al abrir pestañas con muchos gráficos.
  // Dos colas: lo que el usuario está esperando (abrir un gráfico, cambiar de periodo) pasa antes que los refrescos de fondo.
  let inFlight = 0; const hiQ = [], loQ = [];
  const acquire = bg => inFlight < 4 ? (inFlight++, Promise.resolve()) : new Promise(r => (bg ? loQ : hiQ).push(r));
  const release = () => { const n = hiQ.shift() || loQ.shift(); if (n) n(); else inFlight--; };
  async function yget(path, bg) {
    await acquire(bg);
    try { return await ygetRaw(path); } finally { release(); }
  }
  async function ygetRaw(path) {
    net.calls++;
    let err;
    for (const h of ['query1', 'query2']) {
      try {
        const d = await get(`https://${h}.finance.yahoo.com${path}`);
        if (net.backoff > 1 || net.paused) { net.backoff = Math.max(1, net.backoff / 2); net.paused = false; A.emit('net'); }
        net.lastOk = Date.now();
        return d;
      } catch (e) { err = e; }
    }
    if (err?.status === 429) { net.backoff = Math.min(8, net.backoff * 2); net.paused = true; A.emit('net'); }
    throw err;
  }

  // Precios conocidos (alimentados por spark y chart) para listas, mercados y alertas.
  A.quotes = {};
  const setQuote = (s, q) => { A.quotes[s] = { ...A.quotes[s], ...q, t: Date.now() }; };

  A.RANGES = { '1D': ['1d', '2m'], '5D': ['5d', '15m'], '1M': ['1mo', '1h'], '6M': ['6mo', '1d'], '1A': ['1y', '1d'], '5A': ['5y', '1wk'], 'MÁX': ['max', '1mo'] };
  A.isDaily = r => ['6M', '1A', '5A', 'MÁX'].includes(r);

  // Pre/post-market: solo acciones y ETF de EE. UU. Se confirma con hasPrePostMarketData y se recuerda por símbolo.
  A.pp = {};
  A.ppEligible = s => A.pp[s] !== false && !/[\^=.]/.test(s) && !/-USD$/.test(s);
  const wantPP = (s, rk) => !!A.state.settings.prepost && (rk === '1D' || rk === '5D') && A.ppEligible(s);

  // Caché de gráficos: en memoria (con vida según el periodo) y en disco para pintar al instante al abrir la app.
  // Peticiones iguales simultáneas se comparten.
  const TTL = { '1D': 8e3, '5D': 60e3, '1M': 3 * 60e3, '6M': 2 * 60e3, '1A': 2 * 60e3 }, ttlOf = rk => TTL[rk] || 10 * 60e3;
  const CKEY = 'mm.charts', mem = new Map(), pending = new Map();
  let disk = {}; try { disk = JSON.parse(localStorage.getItem(CKEY)) || {}; } catch {}
  let diskT = null;
  const saveDisk = () => { clearTimeout(diskT); diskT = setTimeout(() => {
    // Los más recientes, sin pasar de ~1 MB para no quitar sitio a tus datos (carteras, listas…)
    const keys = Object.keys(disk).sort((a, b) => disk[b].t - disk[a].t).slice(0, 30);
    const o = {}; let size = 0;
    for (const k of keys) { const n = JSON.stringify(disk[k]).length; if (size + n > 1e6) break; size += n; o[k] = disk[k]; }
    disk = o;
    try { localStorage.setItem(CKEY, JSON.stringify(o)); } catch { disk = {}; try { localStorage.removeItem(CKEY); } catch {} }
  }, 3000); };
  const ckey = (s, rk) => s + '|' + rk + '|' + (wantPP(s, rk) ? 1 : 0);
  // Último dato conocido (aunque esté caducado) para mostrarlo mientras llega el nuevo.
  A.chartCached = (s, rk) => { const k = ckey(s, rk); return mem.get(k)?.d || disk[k]?.d || null; };
  A.chart = (symbol, rk, opts = {}) => {
    const k = opts.prepost != null ? symbol + '|' + rk + '|' + (opts.prepost ? 1 : 0) : ckey(symbol, rk);
    const c = mem.get(k);
    if (c && Date.now() - c.t < (opts.maxAge ?? ttlOf(rk))) return Promise.resolve(c.d);
    if (pending.has(k)) return pending.get(k);
    const p = chartFetch(symbol, rk, opts).then(d => {
      mem.set(k, { t: Date.now(), d });
      if (d.bars.length) { disk[k] = { t: Date.now(), d }; saveDisk(); }
      return d;
    }).finally(() => pending.delete(k));
    pending.set(k, p);
    return p;
  };
  async function chartFetch(symbol, rk, opts) {
    const [range, interval] = A.RANGES[rk] || A.RANGES['1D'];
    const pp = opts.prepost ?? wantPP(symbol, rk);
    const j = await yget(`/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}&includePrePost=${pp}`, opts.bg);
    const r = j?.chart?.result?.[0];
    if (!r) throw new Error(j?.chart?.error?.description || 'Sin datos');
    const m = r.meta, q = r.indicators?.quote?.[0] || {}, bars = [];
    const hasPP = !!m.hasPrePostMarketData;
    A.pp[symbol] = hasPP;
    // Sesiones regulares: todo lo que quede fuera es pre/post-market
    const tpp = m.tradingPeriods;
    const regs = pp && hasPP ? (Array.isArray(tpp) ? tpp : (tpp?.regular || [])).flat() : [];
    const isReg = t => !regs.length || regs.some(p => t >= p.start && t < p.end);
    const off = A.isDaily(rk) ? 0 : (m.gmtoffset || 0);
    let lastT = -Infinity, lastRaw = null;
    (r.timestamp || []).forEach((t, i) => {
      const c = q.close?.[i]; if (c == null) return;
      const time = t + off; if (time <= lastT) return; lastT = time;
      const ext = !isReg(t);
      bars.push({ time, open: q.open[i] ?? c, high: q.high[i] ?? c, low: q.low[i] ?? c, close: c, volume: q.volume?.[i] || 0, ext });
      lastRaw = { t, c };
    });
    const ctp = m.currentTradingPeriod || {}, tp = ctp.regular;
    // Precio fuera de horario: referencia = último cierre regular (regularMarketPrice)
    let ext = null;
    if (regs.length && lastRaw && !isReg(lastRaw.t)) {
      const lastReg = regs[regs.length - 1], ref = m.regularMarketPrice;
      ext = { kind: lastRaw.t >= lastReg.end ? 'post' : 'pre', price: lastRaw.c, chg: lastRaw.c - ref, pct: (lastRaw.c - ref) / ref * 100, time: lastRaw.t };
    }
    const meta = {
      symbol: m.symbol, name: m.shortName || m.longName || m.symbol, longName: m.longName, exch: m.fullExchangeName || m.exchangeName,
      currency: m.currency, type: m.instrumentType, price: m.regularMarketPrice, prev: m.chartPreviousClose ?? m.previousClose,
      dayPrev: m.previousClose ?? m.chartPreviousClose, dayHigh: m.regularMarketDayHigh, dayLow: m.regularMarketDayLow, volume: m.regularMarketVolume,
      h52: m.fiftyTwoWeekHigh, l52: m.fiftyTwoWeekLow, start: tp?.start, end: tp?.end, tz: m.exchangeTimezoneName,
      hasPP, preStart: hasPP ? ctp.pre?.start : undefined, postEnd: hasPP ? ctp.post?.end : undefined, ext,
    };
    A.rememberName(symbol, meta.name);
    const sess = { start: meta.start, end: meta.end, hasPP, preStart: meta.preStart, postEnd: meta.postEnd };
    if (rk === '1D') setQuote(symbol, { price: meta.price, prev: meta.dayPrev, ...sess, closes: bars.filter(b => !b.ext).map(b => b.close), dayHigh: meta.dayHigh, dayLow: meta.dayLow, ...(pp ? { ext } : {}) });
    else setQuote(symbol, { price: meta.price, ...(pp && rk === '5D' ? { ext } : {}) });
    return { bars, meta };
  }

  // Datos extendidos para filas y tarjetas (spark no admite pre/post): como mucho 1 vez cada 45 s por valor.
  const extLast = {};
  A.extFetch = async symbols => {
    if (!A.state.settings.prepost) return;
    const now = Date.now();
    const list = [...new Set(symbols)].filter(s => A.ppEligible(s) && now - (extLast[s] || 0) > 45000).slice(0, 12);
    list.forEach(s => extLast[s] = now);
    if (!list.length) return;
    await Promise.allSettled(list.map(s => A.chart(s, '1D', { prepost: true, bg: true })));
    A.emit('quotes');
  };
  // Información de pre/post para mostrar (null si no aplica o si la sesión regular está abierta)
  A.extInfo = q => {
    if (!A.state.settings.prepost || !q?.ext || A.session(q).phase === 'open') return null;
    return { ...q.ext, label: q.ext.kind === 'pre' ? 'Pre-market' : 'Post-market' };
  };
  A.extEl = (q, cls = '') => {
    const e = A.extInfo(q); if (!e) return null;
    return A.h('span', { class: 'ext ' + cls + (e.pct >= 0 ? ' up' : ' down') }, A.h('b', null, e.label), ' ' + A.fmt(e.price) + ' ', A.h('span', null, A.fmtPct(e.pct)));
  };

  // Spark: precio + minigráfico del día de hasta 20 valores por petición.
  A.sparkFetch = async symbols => {
    const uniq = [...new Set(symbols)].filter(Boolean);
    const chunks = [];
    for (let i = 0; i < uniq.length; i += 20) chunks.push(uniq.slice(i, i + 20));
    await Promise.all(chunks.map(async ch => {
      const j = await yget(`/v8/finance/spark?symbols=${ch.map(encodeURIComponent).join(',')}&range=1d&interval=5m`);
      for (const s of ch) {
        const d = j?.[s]; if (!d) continue;
        const closes = (d.close || []).filter(v => v != null);
        const price = closes.length ? closes[closes.length - 1] : undefined;
        if (price == null) continue;
        setQuote(s, { price, prev: d.previousClose ?? d.chartPreviousClose, closes, start: d.start, end: d.end });
      }
    }));
    A.emit('quotes');
  };

  A.search = async q => {
    const j = await yget(`/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=12&newsCount=0`);
    return (j?.quotes || []).filter(x => x.symbol).map(x => ({ symbol: x.symbol, name: x.shortname || x.longname || x.symbol, type: x.typeDisp || x.quoteType || '', exch: x.exchDisp || '' }));
  };

  // Estado de la sesión a partir de inicio/fin de la sesión regular.
  A.session = q => {
    if (!q?.start || !q?.end) return { open: false, phase: 'closed', label: '' };
    const now = Date.now() / 1000;
    if (q.end - q.start >= 86000) return { open: true, phase: 'open', label: '24 h' };
    if (now >= q.start && now < q.end) return { open: true, phase: 'open', label: 'Cierra ' + A.fmtTime(q.end) };
    if (q.hasPP && q.preStart && now >= q.preStart && now < q.start) return { open: false, phase: 'pre', label: 'Pre-market · abre ' + A.fmtTime(q.start) };
    if (q.hasPP && q.postEnd && now >= q.end && now < q.postEnd) return { open: false, phase: 'post', label: 'Post-market hasta ' + A.fmtTime(q.postEnd) };
    if (now < q.start) return { open: false, phase: 'closed', label: 'Abre ' + A.fmtTime(q.start) };
    return { open: false, phase: 'closed', label: 'Cerrado' };
  };
  A.sessionText = s => ({ open: '● Abierto', pre: '◐ Pre-market', post: '◑ Post-market', closed: '○ Cerrado' })[s.phase];
  A.pct = q => q?.price != null && q?.prev ? (q.price - q.prev) / q.prev * 100 : null;

  // Histórico diario desde una fecha (para carteras y divisas). Se guarda en memoria: una sola petición por valor.
  // Peniques (GBp/GBX) se pasan a libras. time = 'YYYY-MM-DD' (formato de día de Lightweight Charts).
  const histCache = {};
  // maxAge: los datos de más de 3 h se vuelven a pedir (la app puede quedarse abierta días y los planes necesitan cierres nuevos)
  A.history = (sym, fromKey, maxAge = 3 * 3600e3) => {
    const c = histCache[sym];
    if (c && c.from <= fromKey && Date.now() - c.at < maxAge) return c.p;
    if (c && c.from < fromKey) fromKey = c.from; // al refrescar, se conserva el tramo antiguo ya pedido
    const p1 = Math.floor(PCalc.keyToTs(fromKey) - 10 * 86400), p2 = Math.floor(Date.now() / 1000) + 86400;
    const p = yget(`/v8/finance/chart/${encodeURIComponent(sym)}?period1=${p1}&period2=${p2}&interval=1d&includePrePost=false`).then(j => {
      const r = j?.chart?.result?.[0];
      if (!r) throw new Error(j?.chart?.error?.description || 'Sin datos');
      const m = r.meta, q = r.indicators?.quote?.[0] || {}, pence = m.currency === 'GBp' || m.currency === 'GBX', div = pence ? 100 : 1;
      const bars = []; let last = '';
      (r.timestamp || []).forEach((t, i) => {
        const c = q.close?.[i]; if (c == null) return;
        const key = PCalc.dayKey(t + (m.gmtoffset || 0)); if (key <= last) return; last = key;
        bars.push({ key, time: key, open: (q.open[i] ?? c) / div, high: (q.high[i] ?? c) / div, low: (q.low[i] ?? c) / div, close: c / div, volume: q.volume?.[i] || 0 });
      });
      A.rememberName(sym, m.shortName || m.longName);
      const out = { sym, bars, cur: pence ? 'GBP' : (m.currency || ''), div, name: m.longName || m.shortName || sym, type: m.instrumentType, series: PCalc.makeSeries(bars), price: m.regularMarketPrice / div };
      if (histCache[sym]) histCache[sym].done = out;
      return out;
    });
    histCache[sym] = { from: fromKey, p, at: Date.now() };
    p.catch(() => { if (histCache[sym]?.p === p) delete histCache[sym]; }); // un fallo no se queda en caché
    return p;
  };
  // Precio en vivo en la moneda "grande" del activo (spark/chart dan peniques para .L)
  A.priceDiv = sym => histCache[sym]?.done?.div || 1;
  A.livePrice = sym => { const q = A.quotes[sym]; if (q?.price == null) return null; const c = histCache[sym]; return c?.done ? q.price / c.done.div : q.price; };
})();
