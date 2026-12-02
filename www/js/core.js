/* Núcleo: utilidades, iconos, estado persistente, tema, toasts y minigráficos. */
window.App = window.App || {};
(() => {
  const A = App;

  // ---------- DOM ----------
  // replaceChildren/append con hijos opcionales (cond ? el : null) pintarían el texto «null»: se ignoran los vacíos
  for (const m of ['replaceChildren', 'append']) {
    const orig = Element.prototype[m];
    Element.prototype[m] = function (...kids) { return orig.apply(this, kids.filter(k => k != null && k !== false)); };
  }
  A.$ = (s, r = document) => r.querySelector(s);
  A.$$ = (s, r = document) => [...r.querySelectorAll(s)];
  A.h = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'style') e.style.cssText = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'html') e.innerHTML = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(k));
    return e;
  };

  // ---------- Iconos (trazos estilo Lucide) ----------
  const P = {
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    chart: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/>',
    bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
    more: '<circle cx="12" cy="5" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="12" cy="19" r="1.4"/>',
    back: '<path d="m15 18-6-6 6-6"/>',
    close: '<path d="M18 6 6 18M6 6l12 12"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    grid1: '<rect x="4" y="4" width="16" height="16" rx="2"/>',
    grid2: '<rect x="3" y="4" width="8" height="16" rx="2"/><rect x="13" y="4" width="8" height="16" rx="2"/>',
    grid4: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',
    grid3: '<rect x="2.5" y="4" width="5.5" height="16" rx="1.5"/><rect x="9.25" y="4" width="5.5" height="16" rx="1.5"/><rect x="16" y="4" width="5.5" height="16" rx="1.5"/>',
    simple: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M6 8.5h5M6 17.5h5M15 9l2-2 2 2M15 16l2 2 2-2"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    wallet: '<path d="M3 7a2 2 0 0 1 2-2h13v4"/><path d="M3 7v11a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1V10a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2z"/><circle cx="16.5" cy="14.5" r="1.2"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.6-3.5M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.6 3.5M20 20v-4h-4"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
    down: '<path d="M6 9l6 6 6-6"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
    candles: '<path d="M8 3v3M8 16v5M16 3v6M16 17v4"/><rect x="5.5" y="6" width="5" height="10" rx="1"/><rect x="13.5" y="9" width="5" height="8" rx="1"/>',
    line: '<path d="m3 17 5-6 4 3 4-7 5 5"/>',
    area: '<path d="m3 17 5-6 4 3 4-7 5 5v8H3z"/>',
    bars: '<path d="M7 4v16M4 8h3M7 15h3M17 4v16M14 7h3M17 13h3"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
    open: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>',
    swap: '<path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>',
    check: '<path d="m5 12 5 5 9-10"/>',
    drag: '<circle cx="9" cy="6" r="1.2"/><circle cx="15" cy="6" r="1.2"/><circle cx="9" cy="12" r="1.2"/><circle cx="15" cy="12" r="1.2"/><circle cx="9" cy="18" r="1.2"/><circle cx="15" cy="18" r="1.2"/>',
  };
  A.icon = (name, cls = '') => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic ' + cls);
    s.innerHTML = P[name] || ''; return s;
  };
  A.hydrateIcons = (root = document) => A.$$('i[data-icon]', root).forEach(i => i.replaceWith(A.icon(i.dataset.icon)));

  // ---------- Formato ----------
  const nf = {};
  A.fmt = (n, d) => {
    if (n == null || !isFinite(n)) return '–';
    if (d == null) d = Math.abs(n) >= 1000 ? 2 : Math.abs(n) >= 1 ? 2 : 4;
    const k = d; nf[k] = nf[k] || new Intl.NumberFormat('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });
    return nf[k].format(n);
  };
  A.fmtPct = p => p == null || !isFinite(p) ? '–' : (p > 0 ? '+' : '') + A.fmt(p, 2) + ' %';
  A.fmtChg = c => c == null || !isFinite(c) ? '–' : (c > 0 ? '+' : '') + A.fmt(c);
  A.fmtBig = n => n == null ? '–' : new Intl.NumberFormat('es-ES', { notation: 'compact', maximumFractionDigits: 2 }).format(n);
  A.fmtTime = ts => new Date(ts * 1000).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  A.uid = () => Math.random().toString(36).slice(2, 9);

  // ---------- Catálogo de mercados ----------
  A.REGIONS = [
    { id: 'us', name: 'América', items: [['^IXIC', 'NASDAQ Composite'], ['^NYA', 'NYSE Composite'], ['^GSPC', 'S&P 500'], ['^DJI', 'Dow Jones'], ['^RUT', 'Russell 2000'], ['^GSPTSE', 'S&P/TSX Canadá'], ['^BVSP', 'Bovespa Brasil'], ['^MXX', 'IPC México']] },
    { id: 'eu', name: 'Europa', items: [['^IBEX', 'IBEX 35'], ['^GDAXI', 'DAX'], ['^FTSE', 'FTSE 100'], ['^FCHI', 'CAC 40'], ['^STOXX50E', 'Euro Stoxx 50'], ['FTSEMIB.MI', 'FTSE MIB'], ['^AEX', 'AEX'], ['^SSMI', 'SMI Suiza']] },
    { id: 'as', name: 'Asia-Pacífico', items: [['^N225', 'Nikkei 225'], ['^HSI', 'Hang Seng'], ['000001.SS', 'Shanghái Comp.'], ['^KS11', 'KOSPI'], ['^BSESN', 'Sensex India'], ['^AXJO', 'ASX 200'], ['^TWII', 'Taiwán'], ['^STI', 'Singapur STI']] },
    { id: 'cr', name: 'Cripto', items: [['BTC-USD', 'Bitcoin'], ['ETH-USD', 'Ethereum'], ['SOL-USD', 'Solana'], ['XRP-USD', 'XRP'], ['BNB-USD', 'BNB'], ['ADA-USD', 'Cardano']] },
    { id: 'fx', name: 'Divisas y materias', items: [['EURUSD=X', 'EUR/USD'], ['EURGBP=X', 'EUR/GBP'], ['USDJPY=X', 'USD/JPY'], ['GC=F', 'Oro'], ['SI=F', 'Plata'], ['CL=F', 'Petróleo WTI']] },
  ];
  A.names = {};
  A.REGIONS.forEach(r => r.items.forEach(([s, n]) => A.names[s] = n));
  A.nameOf = s => A.names[s] || A.state?.names?.[s] || s;
  A.rememberName = (s, n) => { if (n && !A.names[s] && A.state.names[s] !== n) { A.state.names[s] = n; A.save(); } };

  // ---------- Paletas ----------
  A.ACCENTS = { Azul: '#3b82f6', Índigo: '#6366f1', Violeta: '#a855f7', Rosa: '#ec4899', Naranja: '#f97316', Ámbar: '#f5b301', Verde: '#10b981', Cian: '#06b6d4' };
  A.PALETTES = {
    classic: { name: 'Clásico', up: '#16c784', down: '#ea3943' },
    inverted: { name: 'Invertido (Asia)', up: '#ea3943', down: '#16c784' },
    cvd: { name: 'Daltonismo', up: '#2f8cff', down: '#ff9f1a' },
    mono: { name: 'Suave', up: '#4fb39c', down: '#d9707a' },
  };
  A.FOLDER_ICONS = ['⭐', '💼', '🚀', '💰', '🏦', '⚡', '🛢️', '💊', '🖥️', '🌍', '🇪🇸', '🇺🇸', '🪙', '📈', '🎯', '🔥'];
  A.FOLDER_COLORS = ['#f5b301', '#3b82f6', '#10b981', '#ef4444', '#a855f7', '#ec4899', '#f97316', '#06b6d4', '#64748b'];

  // ---------- Estado persistente ----------
  const KEY = 'bolsa.v2'; // se mantiene la clave para no perder datos al actualizar
  A.MAX_PANELS = 50;
  const defPanel = s => ({ s, r: '1D', type: null, ind: null });
  const defaults = () => ({
    v: 5,
    tx: [], manuals: [], plans: [], invest: { seg: 'real', range: 'MAX' },
    // Carteras: cada una con su divisa. Los id 'real' y 'exp' se mantienen (las operaciones antiguas apuntan a ellos)
    portfolios: [{ id: 'real', name: 'Mi cartera', kind: 'real', cur: 'EUR', icon: '💼' }, { id: 'exp', name: 'Experimentos', kind: 'exp', cur: 'EUR', icon: '🧪' }],
    view: 'markets',
    settings: { theme: 'auto', accent: '#3b82f6', palette: 'classic', chartType: 'candle', grid: true, volume: true, sma20: false, sma50: false, ema20: false, refresh: 15, prepost: true, simple: false, baseCur: "EUR", notifyAlerts: false, notifyAsked: false },
    tabs: [
      { id: A.uid(), name: 'EE.UU.', cols: 2, panels: ['^IXIC', '^NYA', '^GSPC', '^DJI', '^RUT', 'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA'].map(defPanel) },
      { id: A.uid(), name: 'Europa', cols: 2, panels: ['^IBEX', '^GDAXI', '^FTSE', '^FCHI', '^STOXX50E', 'FTSEMIB.MI', '^AEX', '^SSMI'].map(defPanel) },
      { id: A.uid(), name: 'España', cols: 2, panels: ['^IBEX', 'SAN.MC', 'BBVA.MC', 'ITX.MC', 'IBE.MC', 'TEF.MC', 'REP.MC', 'CABK.MC'].map(defPanel) },
      { id: A.uid(), name: 'Asia', cols: 2, panels: ['^N225', '^HSI', '000001.SS', '^KS11', '^BSESN', '^AXJO', '^TWII', '^STI'].map(defPanel) },
      { id: A.uid(), name: 'Cripto', cols: 2, panels: ['BTC-USD', 'ETH-USD', 'SOL-USD', 'XRP-USD', 'BNB-USD', 'ADA-USD'].map(defPanel) },
    ],
    curTab: 0,
    folders: [
      { id: 'fav', name: 'Favoritos', icon: '⭐', color: '#f5b301', items: ['^IXIC', '^IBEX', 'AAPL', 'BTC-USD'] },
      { id: A.uid(), name: 'Tecnológicas', icon: '🖥️', color: '#3b82f6', items: ['AAPL', 'MSFT', 'NVDA', 'GOOGL', 'AMZN', 'META'] },
      { id: A.uid(), name: 'IBEX', icon: '🇪🇸', color: '#ef4444', items: ['SAN.MC', 'BBVA.MC', 'ITX.MC', 'IBE.MC', 'TEF.MC'] },
    ],
    curFolder: 'fav',
    alerts: [],
    names: { AAPL: 'Apple', MSFT: 'Microsoft', NVDA: 'NVIDIA', GOOGL: 'Alphabet', AMZN: 'Amazon', META: 'Meta', TSLA: 'Tesla', 'SAN.MC': 'Banco Santander', 'BBVA.MC': 'BBVA', 'ITX.MC': 'Inditex', 'IBE.MC': 'Iberdrola', 'TEF.MC': 'Telefónica', 'REP.MC': 'Repsol', 'CABK.MC': 'CaixaBank' },
    marketsFilter: 'all',
  });
  A.defPanel = defPanel;

  // Pestaña con «layout» antiguo (1, 2 o 4 gráficos fijos) → columnas + solo los gráficos que se veían
  const fromLayout = t => {
    const n = [1, 2, 4].includes(t.layout) ? t.layout : 2;
    const { layout, ...rest } = t;
    return { ...rest, cols: n === 1 ? 1 : 2, panels: (t.panels || []).slice(0, n) };
  };
  function load() {
    let st = null;
    try { st = JSON.parse(localStorage.getItem(KEY)); } catch {}
    const d = defaults();
    if (!st || ![2, 3, 4, 5].includes(st.v)) {
      // Migración desde la versión 1 ({cur, tabs:[{name, layout, panels}]})
      try {
        const old = JSON.parse(localStorage.getItem('bolsa'));
        if (old?.tabs?.length) {
          d.tabs = old.tabs.map(t => fromLayout({ id: A.uid(), name: t.name || 'Pestaña', layout: t.layout,
            panels: (t.panels || []).map(p => defPanel(typeof p === 'string' ? p : p.s)).filter(p => p.s) }));
          d.curTab = Math.min(old.cur || 0, d.tabs.length - 1);
        }
      } catch {}
      return d;
    }
    // v2 → v3: se conserva todo (carpetas, favoritos, alertas, ajustes); solo cambian las pestañas
    if (st.v === 2) st.tabs = (st.tabs || []).map(t => t.cols ? t : fromLayout(t));
    // v4 → v5: las dos carteras fijas pasan a ser carteras propias con divisa (la que tenía la app); alertas con tipo
    if (!Array.isArray(st.portfolios) || !st.portfolios.length) {
      const cur = st.settings?.baseCur || 'EUR';
      st.portfolios = [{ id: 'real', name: 'Reales', kind: 'real', cur, icon: '💼' }, { id: 'exp', name: 'Experimentos', kind: 'exp', cur, icon: '🧪' }];
    }
    (st.alerts || []).forEach(a => { a.type = a.type || 'price'; });
    if (st.curFolder === 'alerts') st.curFolder = 'fav'; // las alertas tienen ahora su propia pestaña
    st.v = 5;
    // Rellenar campos que falten (versiones intermedias)
    st.settings = { ...d.settings, ...st.settings };
    st.tabs.forEach(t => { if (!t.panels?.length) t.panels = [defPanel('^IXIC')]; t.panels = t.panels.slice(0, A.MAX_PANELS); t.cols = t.cols || 2; });
    for (const k of Object.keys(d)) if (st[k] == null) st[k] = d[k];
    if (!st.folders.find(f => f.id === 'fav')) st.folders.unshift(d.folders[0]);
    if (!st.tabs.length) st.tabs = d.tabs;
    if (!st.portfolios.find(p => p.id === st.invest?.seg)) st.invest.seg = st.portfolios[0].id;
    return st;
  }
  A.state = load();
  let saveT;
  const noSave = /[?&]shot=1/.test(location.search); // capturas de depuración: no tocar el estado guardado
  const flush = () => { if (noSave || A.noFlush) return; clearTimeout(saveT); try { localStorage.setItem(KEY, JSON.stringify(A.state)); } catch {} };
  A.save = () => { if (noSave || A.noFlush) return; clearTimeout(saveT); saveT = setTimeout(flush, 150); };
  A.flush = flush; // al cambiar de app o cerrar: nunca perder una compra recién anotada
  document.addEventListener("visibilitychange", () => document.hidden && flush());
  addEventListener("pagehide", flush);
  A.resetAll = () => { A.noFlush = true; try { localStorage.removeItem(KEY); localStorage.removeItem('bolsa'); } catch {} location.reload(); };

  A.lastTouch = 0;
  document.addEventListener('pointerdown', () => { A.lastTouch = Date.now(); }, true);
  A.touching = () => Date.now() - A.lastTouch < 2500 || A.dragging;

  // Botón ⚙ de Ajustes para las cabeceras (Ajustes ya no está en la barra inferior del móvil)
  A.settingsBtn = () => A.h('button', { class: 'icon-btn', 'aria-label': 'Ajustes', title: 'Ajustes', onclick: () => A.showView('settings') }, A.icon('settings'));

  // Favoritos
  A.fav = () => A.state.folders.find(f => f.id === 'fav');
  A.isFav = s => A.fav().items.includes(s);
  A.toggleFav = s => {
    const f = A.fav(), i = f.items.indexOf(s);
    if (i >= 0) f.items.splice(i, 1); else f.items.push(s);
    A.save(); A.emit('folders'); A.toast(i >= 0 ? 'Quitado de Favoritos' : '⭐ Añadido a Favoritos');
    return i < 0;
  };

  // ---------- Eventos simples ----------
  const subs = {};
  A.on = (ev, fn) => (subs[ev] = subs[ev] || []).push(fn);
  A.emit = (ev, d) => (subs[ev] || []).forEach(fn => { try { fn(d); } catch (e) { console.error(e); } });

  // ---------- Tema ----------
  const mq = matchMedia('(prefers-color-scheme: light)');
  A.themeMode = () => A.state.settings.theme === 'auto' ? (mq.matches ? 'light' : 'dark') : A.state.settings.theme;
  A.colors = () => {
    const s = A.state.settings, pal = A.PALETTES[s.palette] || A.PALETTES.classic, light = A.themeMode() === 'light';
    return { up: pal.up, down: pal.down, acc: s.accent, light,
      txt: light ? '#0f1720' : '#e7edf5', mut: light ? '#5d6b7c' : '#8a97a8',
      grid: light ? '#eef1f5' : '#18202b', line: light ? '#dde3ea' : '#243042', bg: light ? '#ffffff' : '#121821' };
  };
  A.alpha = (hex, a) => hex + Math.round(a * 255).toString(16).padStart(2, '0');
  A.applyTheme = () => {
    const c = A.colors(), r = document.documentElement;
    r.dataset.theme = A.themeMode();
    r.style.setProperty('--acc', c.acc); r.style.setProperty('--acc-soft', A.alpha(c.acc, .16));
    r.style.setProperty('--up', c.up); r.style.setProperty('--down', c.down);
    r.style.setProperty('--up-soft', A.alpha(c.up, .14)); r.style.setProperty('--down-soft', A.alpha(c.down, .14));
    A.emit('theme');
  };
  mq.addEventListener?.('change', () => A.state.settings.theme === 'auto' && A.applyTheme());

  // ---------- Toasts ----------
  A.toast = (msg, kind = '') => {
    const t = A.h('div', { class: 'toast ' + kind }, msg);
    A.$('#toasts').append(t);
    requestAnimationFrame(() => t.classList.add('in'));
    setTimeout(() => { t.classList.remove('in'); setTimeout(() => t.remove(), 300); }, kind === 'alert' ? 6000 : 2200);
  };

  // ---------- Minigráfico (canvas) ----------
  A.spark = (canvas, closes, prev) => {
    const dpr = devicePixelRatio || 1, w = canvas.clientWidth || 80, hh = canvas.clientHeight || 32;
    canvas.width = w * dpr; canvas.height = hh * dpr;
    const g = canvas.getContext('2d'); g.scale(dpr, dpr); g.clearRect(0, 0, w, hh);
    const pts = (closes || []).filter(v => v != null);
    if (pts.length < 2) return;
    const c = A.colors(), last = pts[pts.length - 1], up = last >= (prev ?? pts[0]);
    let mn = Math.min(...pts), mx = Math.max(...pts);
    if (prev != null) { mn = Math.min(mn, prev); mx = Math.max(mx, prev); }
    const pad = 3, rng = mx - mn || 1, X = i => i / (pts.length - 1) * w, Y = v => pad + (1 - (v - mn) / rng) * (hh - pad * 2);
    if (prev != null) { g.setLineDash([2, 3]); g.strokeStyle = c.mut + '88'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, Y(prev)); g.lineTo(w, Y(prev)); g.stroke(); g.setLineDash([]); }
    const col = up ? c.up : c.down;
    g.beginPath(); pts.forEach((v, i) => i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v)));
    g.strokeStyle = col; g.lineWidth = 1.6; g.lineJoin = 'round'; g.stroke();
    g.lineTo(w, hh); g.lineTo(0, hh); g.closePath();
    const grd = g.createLinearGradient(0, 0, 0, hh); grd.addColorStop(0, A.alpha(col, .25)); grd.addColorStop(1, A.alpha(col, 0));
    g.fillStyle = grd; g.fill();
  };

  // Chip de variación
  A.chip = (pct, cls = '') => A.h('span', { class: 'chip ' + (pct > 0 ? 'up' : pct < 0 ? 'down' : '') + ' ' + cls }, A.fmtPct(pct));

  // Pulsación larga
  A.longPress = (el, fn) => {
    let t, x0 = 0, y0 = 0, firedAt = 0;
    const fire = e => { if (Date.now() - firedAt < 800) return; firedAt = Date.now(); el._lp = true; fn(e); navigator.vibrate?.(15); };
    el.addEventListener('pointerdown', e => { el._lp = false; x0 = e.clientX; y0 = e.clientY; clearTimeout(t); t = setTimeout(() => fire(e), 480); });
    // Tolerancia de 10 px: el dedo siempre tiembla un poco
    el.addEventListener('pointermove', e => { if (Math.hypot(e.clientX - x0, e.clientY - y0) > 10) clearTimeout(t); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => el.addEventListener(ev, () => clearTimeout(t)));
    el.addEventListener('click', e => { if (el._lp) { e.stopPropagation(); e.preventDefault(); el._lp = false; } }, true);
    // Android también lanza contextmenu en pulsación larga: evitar menú doble
    el.addEventListener('contextmenu', e => { e.preventDefault(); clearTimeout(t); fire(e); });
  };
})();
