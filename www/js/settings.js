/* Vista Ajustes: apariencia, colores, gráficos y datos. */
(() => {
  const A = App, h = A.h, S = () => A.state.settings;
  const set = (k, v) => { S()[k] = v; A.save(); A.applyTheme(); A.emit('settings'); draw(); };
  let body;

  const seg = (k, opts) => h('div', { class: 'seg full' }, ...opts.map(([v, l, ic]) => h('button', { class: S()[k] === v ? 'on' : '', onclick: () => set(k, v) }, ic ? A.icon(ic) : null, l)));
  const toggle = (k, label, sub) => h('label', { class: 'set-row' }, h('div', { class: 'grow' }, h('div', { class: 'ttl' }, label), sub ? h('div', { class: 'sub' }, sub) : null),
    h('input', { type: 'checkbox', class: 'switch', checked: !!S()[k], onchange: e => set(k, e.target.checked) }));
  const section = (title, ...kids) => h('div', { class: 'card' }, h('div', { class: 'card-title' }, title), ...kids);

  // ---- Copia de seguridad: JSON en texto (sin permisos ni plugins) ----
  function backup() {
    const json = JSON.stringify(A.state);
    const ta = h('textarea', { class: 'input mono', readonly: true, rows: 8 }); ta.value = json;
    const ok = h('div', { class: 'hint left' }, 'Pulsa «Copiar» y pégalo en una nota o mensaje a ti mismo.');
    A.openSheet({ title: 'Copia de seguridad', cls: 'tall', body: h('div', { class: 'pad col' }, ok, ta,
      h('button', { class: 'btn primary', onclick: async () => { try { await navigator.clipboard.writeText(json); ok.textContent = '✓ Copiado al portapapeles'; } catch { ta.select(); ok.textContent = 'Selecciona el texto y cópialo manualmente.'; } } }, A.icon('copy'), 'Copiar')) });
  }
  function restore() {
    const ta = h('textarea', { class: 'input mono', rows: 8, placeholder: 'Pega aquí tu copia…' }), err = h('div', { class: 'form-err', hidden: true });
    A.openSheet({ title: 'Restaurar copia', cls: 'tall', body: h('div', { class: 'pad col' }, h('p', { class: 'hint left' }, 'Sustituirá todos los datos actuales de la app.'), ta, err,
      h('button', { class: 'btn danger', onclick: async () => {
        let o; try { o = JSON.parse(ta.value); } catch { err.textContent = 'El texto no es una copia válida.'; err.hidden = false; return; }
        if (!o || !Array.isArray(o.tabs) || !o.settings) { err.textContent = 'No parece una copia de Mr. Market.'; err.hidden = false; return; }
        if (!await A.confirmSheet('Restaurar copia', 'Se reemplazarán tus datos actuales.', 'Restaurar')) return;
        A.noFlush = true; try { localStorage.setItem('bolsa.v2', JSON.stringify(o)); } catch {} location.reload();
      } }, 'Restaurar')) });
  }

  function draw() {
    const c = A.colors();
    body.replaceChildren(
      section('Notificaciones',
        h('label', { class: 'set-row' }, h('div', { class: 'grow' }, h('div', { class: 'ttl' }, 'Avisos en el teléfono'),
          h('div', { class: 'sub' }, A.notify.available() ? 'Alertas de precio y recordatorios de inversiones periódicas, aunque la app esté cerrada (cada ~15 min)' : 'Solo disponible en la app de Android')),
          h('input', { type: 'checkbox', class: 'switch', checked: A.notify.on(), disabled: !A.notify.available(),
            onchange: async e => { const want = e.target.checked, ok = await A.notify.setEnabled(want); if (want && !ok) e.target.checked = false; draw(); } })),
        A.notify.on() ? h('div', { class: 'row gap wrap' },
          h('button', { class: 'btn sm', onclick: () => A.notify.test() }, A.icon('bell'), 'Enviar prueba'),
          h('button', { class: 'btn sm', onclick: () => A.notify.battery() }, 'Ahorro de batería')) : null,
        A.notify.on() ? h('p', { class: 'hint left' }, 'Si no te llegan avisos con la app cerrada, algunos móviles (Xiaomi, Samsung, Huawei…) pausan las tareas en segundo plano: pulsa «Ahorro de batería» y elige «Sin restricciones» para Mr. Market. El aviso no es instantáneo: puede tardar hasta ~15 min.') : null),
      section('Tu divisa',
        h('select', { class: 'input', onchange: e => set('baseCur', e.target.value) }, ...A.CURRENCIES.map(c => h('option', { value: c, selected: S().baseCur === c }, `${c} · ${A.csym(c)}`))),
        h('p', { class: 'hint left' }, 'Cada cartera de Inversiones tiene su propia divisa (elígela al crearla o mantén pulsada la cartera). Aquí eliges la tuya: se usa para mostrar al lado la conversión «≈» y el total de tu patrimonio.')),
      section('Tema', seg('theme', [['auto', 'Auto'], ['light', 'Claro'], ['dark', 'Oscuro']])),
      section('Color de acento', h('div', { class: 'swatches' }, ...Object.entries(A.ACCENTS).map(([n, v]) => h('button', { class: S().accent === v ? 'on' : '', title: n, style: `--sw:${v}`, onclick: () => set('accent', v) })))),
      section('Colores de subida / bajada', h('div', { class: 'palette-grid' }, ...Object.entries(A.PALETTES).map(([k, p]) => h('button', { class: 'palette' + (S().palette === k ? ' on' : ''), onclick: () => set('palette', k) },
        h('div', { class: 'pal-demo' }, h('i', { style: `background:${p.up};height:70%` }), h('i', { style: `background:${p.down};height:45%` }), h('i', { style: `background:${p.up};height:90%` }), h('i', { style: `background:${p.down};height:60%` })),
        h('span', null, p.name), h('span', { class: 'sub' }, h('b', { style: `color:${p.up}` }, '▲ +1,2 %'), ' ', h('b', { style: `color:${p.down}` }, '▼ −0,8 %')))))),
      section('Gráficos',
        toggle('simple', 'Modo simple', 'Tarjetas grandes con precio, variación, rango del día y minigráfico'),
        toggle('prepost', 'Pre-market y post-market', 'Acciones de EE. UU.: velas atenuadas fuera de horario y precio extendido'),
        h('div', { class: 'field-label' }, 'Tipo por defecto'),
        seg('chartType', [['candle', 'Velas', 'candles'], ['bars', 'Barras', 'bars'], ['line', 'Línea', 'line'], ['area', 'Área', 'area']]),
        toggle('grid', 'Líneas de cuadrícula'),
        toggle('volume', 'Mostrar volumen', 'Histograma en la parte inferior'),
        toggle('sma20', 'Media móvil SMA 20', 'Amarillo'),
        toggle('sma50', 'Media móvil SMA 50', 'Violeta'),
        toggle('ema20', 'Media exponencial EMA 20', 'Cian'),
        h('p', { class: 'hint' }, 'Cada gráfico puede sobrescribir estos valores desde su menú ⋯')),
      section('Datos',
        h('div', { class: 'field-label' }, 'Frecuencia de actualización'),
        seg('refresh', [[5, '5 s'], [15, '15 s'], [30, '30 s'], [60, '1 min']]),
        h('p', { class: 'hint' }, 'Fuente: Yahoo Finance. Según el mercado los datos pueden tener retraso (hasta 15 min). Intervalos cortos consumen más datos y pueden provocar bloqueos temporales.')),
      section('Copia de seguridad',
        h('p', { class: 'hint left' }, 'Tus datos solo viven en este dispositivo (carteras, listas, alertas). Guarda una copia antes de cambiar de móvil o desinstalar.'),
        h('button', { class: 'btn', onclick: backup }, A.icon('copy'), 'Crear copia (texto)'),
        h('button', { class: 'btn', onclick: restore }, A.icon('down'), 'Restaurar desde copia')),
      section('General',
        h('button', { class: 'btn danger', onclick: async () => { if (await A.confirmSheet('Restablecer', 'Se borrarán pestañas, carpetas, alertas, inversiones y ajustes. Haz antes una copia de seguridad si quieres conservarlos.', 'Restablecer')) A.resetAll(); } }, A.icon('trash'), 'Restablecer la app'),
        h('p', { class: 'hint center' }, 'Mr. Market · v5.1.1'),
        h('p', { class: 'hint center' }, 'Datos: Yahoo Finance · Gráficos: TradingView Lightweight Charts™ (tradingview.com)')),
    );
    void c;
  }

  const V = A.views = A.views || {};
  V.settings = {
    mount(el) {
      body = h('div', { class: 'content-col settings' });
      el.append(h('header', { class: 'topbar' }, h('button', { class: 'icon-btn', 'aria-label': 'Volver', onclick: () => A.showView(A.prevView || 'markets') }, A.icon('back')),
        h('div', { class: 'grow' }, h('h1', null, 'Ajustes'), h('div', { class: 'sub' }, 'Personaliza la app'))), h('div', { class: 'scroll-area' }, body));
      draw();
    },
    symbols: () => [],
  };
})();
