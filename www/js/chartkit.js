/* Envoltorio de Lightweight Charts 4.2: tipos, indicadores, volumen y tema en caliente. */
(() => {
  const A = App, LWC = window.LightweightCharts;
  const live = new Set();
  A.on('theme', () => live.forEach(c => c.restyle()));
  A.on('settings', () => live.forEach(c => c.restyle()));

  const sma = (bars, n) => {
    const out = []; let sum = 0;
    bars.forEach((b, i) => { sum += b.close; if (i >= n) sum -= bars[i - n].close; if (i >= n - 1) out.push({ time: b.time, value: sum / n }); });
    return out;
  };
  const ema = (bars, n) => {
    const out = [], k = 2 / (n + 1); let e;
    bars.forEach((b, i) => { e = i === 0 ? b.close : b.close * k + e * (1 - k); if (i >= n - 1) out.push({ time: b.time, value: e }); });
    return out;
  };
  const IND = {
    sma20: { label: 'SMA 20', color: '#f5b301', calc: b => sma(b, 20) },
    sma50: { label: 'SMA 50', color: '#a855f7', calc: b => sma(b, 50) },
    ema20: { label: 'EMA 20', color: '#06b6d4', calc: b => ema(b, 20) },
  };
  A.INDICATORS = IND;

  class ChartBox {
    // opts: { type, ind:{sma20,sma50,ema20,volume}, compact }
    constructor(el, opts = {}) {
      this.el = el; this.opts = opts; this.bars = null; this.ind = {};
      const c = A.colors();
      this.chart = LWC.createChart(el, {
        autoSize: true,
        layout: { attributionLogo: false, background: { type: 'solid', color: 'transparent' }, textColor: c.mut, fontFamily: 'inherit', fontSize: opts.compact ? 10 : 11 },
        grid: { vertLines: { visible: false }, horzLines: { color: c.grid, visible: A.state.settings.grid } },
        rightPriceScale: { borderVisible: false, scaleMargins: { top: .12, bottom: .08 } },
        timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false, rightOffset: 3, fixLeftEdge: true },
        crosshair: { mode: 0, vertLine: { labelBackgroundColor: c.acc }, horzLine: { labelBackgroundColor: c.acc } },
        handleScroll: { vertTouchDrag: false, horzTouchDrag: true, mouseWheel: true, pressedMouseMove: true },
        handleScale: { axisPressedMouseMove: true, mouseWheel: true, pinch: true },
        localization: { locale: 'es-ES', priceFormatter: p => A.fmt(p) },
      });
      live.add(this);
      this.build();
    }
    get type() { return this.opts.type || A.state.settings.chartType; }
    indOn(k) { const o = this.opts.ind; return o && o[k] != null ? o[k] : A.state.settings[k]; }
    build() {
      const c = A.colors();
      if (this.main) this.chart.removeSeries(this.main);
      const t = this.type, base = { priceLineVisible: true, lastValueVisible: true, priceLineStyle: 2 };
      if (t === 'candle') this.main = this.chart.addCandlestickSeries({ ...base, upColor: c.up, downColor: c.down, borderUpColor: c.up, borderDownColor: c.down, wickUpColor: c.up, wickDownColor: c.down });
      else if (t === 'bars') this.main = this.chart.addBarSeries({ ...base, upColor: c.up, downColor: c.down, thinBars: false });
      else if (t === 'line') this.main = this.chart.addLineSeries({ ...base, color: c.acc, lineWidth: 2 });
      else this.main = this.chart.addAreaSeries({ ...base, lineColor: c.acc, topColor: A.alpha(c.acc, .32), bottomColor: A.alpha(c.acc, 0), lineWidth: 2 });
      this.syncIndicators();
      if (this.bars) this.fill(false);
    }
    syncIndicators() {
      for (const k in IND) {
        const on = this.indOn(k);
        if (on && !this.ind[k]) this.ind[k] = this.chart.addLineSeries({ color: IND[k].color, lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
        if (!on && this.ind[k]) { this.chart.removeSeries(this.ind[k]); delete this.ind[k]; }
      }
      const vol = this.indOn('volume');
      if (vol && !this.vol) {
        this.vol = this.chart.addHistogramSeries({ priceScaleId: 'vol', priceFormat: { type: 'volume' }, priceLineVisible: false, lastValueVisible: false });
        this.chart.priceScale('vol').applyOptions({ scaleMargins: { top: .82, bottom: 0 } });
      }
      if (!vol && this.vol) { this.chart.removeSeries(this.vol); this.vol = null; }
      this.chart.priceScale('right').applyOptions({ scaleMargins: { top: .12, bottom: vol ? .2 : .08 } });
    }
    // Extras de inversión: marcadores de compra/venta y línea de precio medio (se reaplican al reconstruir la serie)
    setExtras(x) { this.extras = x || null; this.applyExtras(); }
    applyExtras() {
      if (this.priceLines) { this.priceLines.forEach(l => { try { this.main.removePriceLine(l); } catch {} }); }
      this.priceLines = [];
      const x = this.extras; if (!x) { try { this.main.setMarkers([]); } catch {} return; }
      try { this.main.setMarkers((x.markers || []).slice().sort((a, b) => a.time < b.time ? -1 : a.time > b.time ? 1 : 0)); } catch {}
      (x.lines || []).forEach(l => this.priceLines.push(this.main.createPriceLine({ price: l.price, color: l.color, lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: l.title })));
    }
    setData(bars, fit) { this.bars = bars; this.fill(fit); }
    fill(fit) {
      const b = this.bars || [], c = A.colors(), t = this.type;
      // Velas de pre/post-market atenuadas
      const dim = col => A.alpha(col, .38);
      let data;
      if (t === 'candle' || t === 'bars') data = b.map(x => {
        const o = { time: x.time, open: x.open, high: x.high, low: x.low, close: x.close };
        if (x.ext) { const col = dim(x.close >= x.open ? c.up : c.down); o.color = col; o.borderColor = col; o.wickColor = col; }
        return o;
      });
      else if (t === 'line') data = b.map(x => x.ext ? { time: x.time, value: x.close, color: dim(c.acc) } : { time: x.time, value: x.close });
      else data = b.map(x => x.ext ? { time: x.time, value: x.close, lineColor: dim(c.acc), topColor: A.alpha(c.acc, .1), bottomColor: A.alpha(c.acc, 0) } : { time: x.time, value: x.close });
      this.main.setData(data);
      for (const k in this.ind) this.ind[k].setData(IND[k].calc(b));
      if (this.vol) this.vol.setData(b.map(x => ({ time: x.time, value: x.volume, color: A.alpha(x.close >= x.open ? c.up : c.down, .45) })));
      this.applyExtras();
      if (fit) this.chart.timeScale().fitContent();
    }
    restyle() {
      const c = A.colors();
      this.chart.applyOptions({ layout: { textColor: c.mut }, grid: { horzLines: { color: c.grid, visible: A.state.settings.grid } },
        crosshair: { vertLine: { labelBackgroundColor: c.acc }, horzLine: { labelBackgroundColor: c.acc } } });
      this.build();
    }
    setOpts(o) { Object.assign(this.opts, o); this.build(); }
    destroy() { live.delete(this); this.chart.remove(); }
  }
  A.ChartBox = ChartBox;
})();
