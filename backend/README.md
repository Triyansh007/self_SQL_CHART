// public/app.js (fixed: separate price / macd / volume charts, synced timeScale)
let candleCache = [];
let timesSec = [];
let isUserInteracting = false;
let autoScroll = true;

// ===== GLOBAL CHART + SERIES REFERENCES =====
let priceChart, macdChart, volumeChart;
let candleSeries;
let volumeSeries;
let macdHist;
let difLine;
let deaLine;

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
function epochForChart(b) {
  if (b && b.openTime) return Number(b.openTime);
  if (b && b.timeIST) {
    const t = new Date(b.timeIST).getTime();
    if (!isNaN(t)) return t;
  }
  return 0;
}

const INTERVAL_MS = {
  '1m': 60 * 1000,
  '5m': 5 * 60 * 1000,
  '15m': 15 * 60 * 1000,
  '30m': 30 * 60 * 1000,
  '1h': 60 * 60 * 1000,
  '2h': 2 * 60 * 60 * 1000,
  '4h': 4 * 60 * 60 * 1000,
  '6h': 6 * 60 * 60 * 1000,
  '8h': 8 * 60 * 60 * 1000,
  '12h': 12 * 60 * 60 * 1000,
  '1d': 24 * 60 * 60 * 1000,
  '1w': 7 * 24 * 60 * 60 * 1000
};
function msFromInterval(tf) { return INTERVAL_MS[tf] || 60000; }

function toChartBar(k) {
  const tfEl = document.getElementById('tfSelect');
  const selectedTf = tfEl ? tfEl.value : '1m';
  const tfMs = msFromInterval(selectedTf || '1m');

  let bucketOpenMs = 0;

  if (k && k.bucketOpenTime != null) {
    bucketOpenMs = Number(k.bucketOpenTime);
  } else if (k && k.parentOpenTime != null) {
    bucketOpenMs = Math.floor(Number(k.parentOpenTime) / tfMs) * tfMs;
  } else if (k && k.openTime != null) {
    if (selectedTf === '1m') {
      bucketOpenMs = Number(k.openTime);
    } else {
      bucketOpenMs = Math.floor(Number(k.openTime) / tfMs) * tfMs;
    }
  } else {
    bucketOpenMs = epochForChart(k);
  }

  const timeSec = Math.floor(bucketOpenMs / 1000);

  return {
    time: timeSec,
    open: Number(k.open),
    high: Number(k.high),
    low: Number(k.low),
    close: Number(k.close),
    volume: Number(k.volume || 0),
    rawOpenTime: bucketOpenMs,
    isFinal: !!k.isFinal,
    macd: k.macd != null ? Number(k.macd) : null,
    macdSignal: k.macdSignal != null ? Number(k.macdSignal) : null,
    macdHist: k.macdHist != null ? Number(k.macdHist) : null,
    __synthetic: !!k.__synthetic,
    __sourceOpenTime: Number(k.openTime || 0),
    __parentOpenMs: (k && k.parentOpenTime) ? Number(k.parentOpenTime) : undefined,
    __bucketOpenMs: (k && k.bucketOpenTime) ? Number(k.bucketOpenTime) : bucketOpenMs
  };
}

function upsertCacheFromChartBar(bar) {
  const idx = timesSec.indexOf(bar.time);

  if (idx !== -1) {
    candleCache[idx] = {
      ...candleCache[idx],
      open: bar.open,
      high: bar.high,
      low: bar.low,
      close: bar.close,
      volume: bar.volume,
      _epochMs: bar.time * 1000,
      _timeSec: bar.time
    };
    timesSec[idx] = bar.time;
    return idx;
  }

  const bucketOpenMs = bar.rawOpenTime || (bar.time * 1000);
  const obj = {
    openTime: bucketOpenMs,
    timestampIST: new Date(bucketOpenMs).toISOString(),
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
    volume: bar.volume,
    closeTime: bucketOpenMs + 60000 - 1,
    __index: candleCache.length,
    _epochMs: bar.time * 1000,
    _timeSec: bar.time
  };

  candleCache.push(obj);
  timesSec.push(bar.time);
  return candleCache.length - 1;
}

function applyIncomingKline(klinePayload) {
  // require candleSeries at minimum
  if (!candleSeries || !volumeSeries || !macdHist || !difLine || !deaLine) return;

  const bar = toChartBar(klinePayload);
  if (!bar || !bar.time) return;

  const idx = timesSec.indexOf(bar.time);
  let existing = idx !== -1 ? candleCache[idx] : null;

  let updateObj;
  if (existing) {
    const openVal = existing.open != null ? Number(existing.open) : Number(bar.open);
    const highVal = Math.max(Number(existing.high || existing.open || openVal), Number(bar.high));
    const lowVal = Math.min(Number(existing.low || existing.open || openVal), Number(bar.low));
    const closeVal = Number(bar.close);
    updateObj = { time: bar.time, open: openVal, high: highVal, low: lowVal, close: closeVal };
  } else {
    updateObj = { time: bar.time, open: bar.open, high: bar.high, low: bar.low, close: bar.close };
  }

  // update candle
  try { candleSeries.update(updateObj); } catch (e) { /* ignore */ }

  const up = Number(updateObj.close) >= Number(updateObj.open);
  const volValue = existing
    ? Number(existing.volume || 0) + Number(bar.volume || 0)
    : Number(bar.volume || 0);

  // update volume (in volumeChart)
  try {
    volumeSeries.update({
      time: updateObj.time,
      value: volValue,
      color: up ? '#0ecb81' : '#f6465d'
    });
  } catch (e) { /* ignore */ }

  // MACD indicators (if present)
  const bucketTime = updateObj.time;
  const ind = (bar.indicators && bar.indicators.macd) ? bar.indicators.macd : null;
  const macdVal = ind ? Number(ind.macd || 0) : (bar.macd != null ? Number(bar.macd) : null);
  const macdSignalVal = ind ? Number(ind.signal || 0) : (bar.macdSignal != null ? Number(bar.macdSignal) : null);
  const macdHistVal = ind ? Number(ind.hist || 0) : (bar.macdHist != null ? Number(bar.macdHist) : null);

  try {
    if (macdHistVal != null) macdHist.update({ time: bucketTime, value: macdHistVal, color: macdHistVal >= 0 ? '#0ecb81' : '#f6465d' });
    if (macdVal != null) difLine.update({ time: bucketTime, value: macdVal });
    if (macdSignalVal != null) deaLine.update({ time: bucketTime, value: macdSignalVal });
  } catch (e) { /* ignore */ }

  const rawOpenMs = bar.__bucketOpenMs || bar.__parentOpenMs || bar.rawOpenTime || (bucketTime * 1000);
  const cacheBar = {
    rawOpenTime: rawOpenMs,
    open: updateObj.open,
    high: updateObj.high,
    low: updateObj.low,
    close: updateObj.close,
    volume: volValue,
    isFinal: bar.isFinal === true
  };

  upsertCacheFromChartBar({
    time: bucketTime,
    open: cacheBar.open,
    high: cacheBar.high,
    low: cacheBar.low,
    close: cacheBar.close,
    volume: cacheBar.volume,
    rawOpenTime: cacheBar.rawOpenTime,
    isFinal: cacheBar.isFinal
  });

  const usedIdx = timesSec.indexOf(bucketTime);
  updateLegendForIndex(usedIdx >= 0 ? usedIdx : candleCache.length - 1);

  if (autoScroll && !isUserInteracting) {
    try { priceChart.timeScale().scrollToRealTime(); } catch (e) { /* ignore */ }
  }
}

// ------------------ helper binary-search
function nearestIndexByTime(timesSecArr, targetSec) {
  let lo = 0, hi = timesSecArr.length - 1;
  if (timesSecArr.length === 0) return -1;
  if (targetSec <= timesSecArr[0]) return 0;
  if (targetSec >= timesSecArr[hi]) return hi;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const t = timesSecArr[mid];
    if (t === targetSec) return mid;
    if (t < targetSec) lo = mid + 1;
    else hi = mid - 1;
  }
  const a = timesSecArr[hi], b = timesSecArr[lo];
  return Math.abs(a - targetSec) <= Math.abs(b - targetSec) ? hi : lo;
}

(async function () {
  const apiBase = '/api';

  const symbolSelect = document.getElementById('symbolSelect');
  const tfSelect = document.getElementById('tfSelect');
  const reloadBtn = document.getElementById('reload');
  const status = document.getElementById('status');

  const pricePaneDiv = document.getElementById('price-chart');
  const macdPaneDiv = document.getElementById('macd-chart');
  const volumePaneDiv = document.getElementById('volume-chart');
  const verticalLine = document.getElementById('verticalLine');
  const hoverBox = document.getElementById('hoverBox');

  /* ===============================
     Common chart options
  =============================== */
  const commonOptions = {
    layout: { background: { color: '#0b0b0d' }, textColor: '#c9d1d6' },
    grid: { vertLines: { color: '#111216' }, horzLines: { color: '#111216' } },
    rightPriceScale: { borderVisible: false },
    timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false },
    localization: {
      timeFormatter: time => {
        const d = new Date(time * 1000);
        return d.toLocaleString('en-IN', {
          timeZone: 'Asia/Kolkata',
          day: '2-digit', month: 'short', year: 'numeric',
          hour: '2-digit', minute: '2-digit'
        });
      }
    }
  };

  // create priceChart (top, timeScale visible here)
  priceChart = LightweightCharts.createChart(pricePaneDiv, {
    ...commonOptions,
    width: pricePaneDiv.clientWidth,
    height: Math.max(240, pricePaneDiv.clientHeight || 240),
    crosshair: {
      mode: LightweightCharts.CrosshairMode.Normal,
      vertLine: { visible: false },
      horzLine: { visible: false }
    },
    handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true },
    handleScale: { axisPressedMouseMove: true }
  });

  candleSeries = priceChart.addCandlestickSeries({
    upColor: '#0ecb81', downColor: '#f6465d',
    wickUpColor: '#0ecb81', wickDownColor: '#f6465d',
    borderVisible: false, priceLineVisible: true
  });

  // create macdChart (bottom panel - timeScale hidden)
  macdChart = LightweightCharts.createChart(macdPaneDiv, {
    ...commonOptions,
    timeScale: { visible: false },
    width: macdPaneDiv.clientWidth,
    height: Math.max(120, macdPaneDiv.clientHeight || 120)
  });
  macdHist = macdChart.addHistogramSeries({ base: 0 });
  difLine = macdChart.addLineSeries({ color: '#f0b90b', lineWidth: 2 });
  deaLine = macdChart.addLineSeries({ color: '#b04eff', lineWidth: 2 });

  // create volumeChart (bottom-most panel)
  volumeChart = LightweightCharts.createChart(volumePaneDiv, {
    ...commonOptions,
    timeScale: { visible: false },
    width: volumePaneDiv.clientWidth,
    height: Math.max(100, volumePaneDiv.clientHeight || 100)
  });
  volumeSeries = volumeChart.addHistogramSeries({
    priceFormat: { type: 'volume' },
    base: 0
  });

  /* ===============================
     Sync time-scales (with guard to prevent infinite loops)
  =============================== */
  let isSyncingRange = false;
  function syncRangeToAll(sourceChart) {
    if (isSyncingRange) return;
    try {
      isSyncingRange = true;
      const range = sourceChart.timeScale().getVisibleRange();
      if (!range) return;
      const targets = [priceChart, macdChart, volumeChart].filter(c => c && c !== sourceChart);
      for (const t of targets) {
        try { t.timeScale().setVisibleRange(range); } catch (e) { /* ignore */ }
      }
    } finally {
      isSyncingRange = false;
    }
  }

  priceChart.timeScale().subscribeVisibleTimeRangeChange(() => syncRangeToAll(priceChart));
  macdChart.timeScale().subscribeVisibleTimeRangeChange(() => syncRangeToAll(macdChart));
  volumeChart.timeScale().subscribeVisibleTimeRangeChange(() => syncRangeToAll(volumeChart));

  /* ===============================
     Toggle logic (show/hide bottom DOM panels)
  =============================== */
  const volBtn = document.getElementById('toggleVol');
  const macdBtn = document.getElementById('toggleMacd');
  let volVisible = false;
  let macdVisible = false;

  function resizeCharts() {
    // call resize on each chart to match DOM sizes
    try { priceChart.resize(pricePaneDiv.clientWidth, Math.max(200, pricePaneDiv.clientHeight || 200)); } catch (e) { }
    try { macdChart.resize(macdPaneDiv.clientWidth, Math.max(120, macdPaneDiv.clientHeight || 120)); } catch (e) { }
    try { volumeChart.resize(volumePaneDiv.clientWidth, Math.max(80, volumePaneDiv.clientHeight || 80)); } catch (e) { }
    // keep visible ranges synced
    try { syncRangeToAll(priceChart); } catch (e) { }
    positionVerticalLineForIndex(activeIndex);
  }

  volBtn.addEventListener('click', () => {
    volVisible = !volVisible;
    volBtn.classList.toggle('active', volVisible);
    document.getElementById('volume-chart').style.display = volVisible ? 'block' : 'none';

    // if enabling, ensure volume data present
    if (volVisible && candleCache.length) {
      volumeSeries.setData(candleCache.map(b => ({ time: b._timeSec, value: Number(b.volume || 0), color: Number(b.close) >= Number(b.open) ? '#0ecb81' : '#f6465d' })));
    }
    setTimeout(resizeCharts, 60);
  });

  macdBtn.addEventListener('click', () => {
    macdVisible = !macdVisible;
    macdBtn.classList.toggle('active', macdVisible);
    document.getElementById('macd-chart').style.display = macdVisible ? 'block' : 'none';

    // if enabling, ensure macd data present
    if (macdVisible && candleCache.length) {
      let prevHist = 0;
      macdHist.setData(candleCache.map(b => {
        const v = Number(b.macdHist || 0);
        const color = v >= 0 ? (v >= prevHist ? '#0ecb81' : 'rgba(14,203,129,0.4)') : (v <= prevHist ? '#f6465d' : 'rgba(246,70,93,0.4)');
        prevHist = v;
        return { time: b._timeSec, value: v, color };
      }));
      difLine.setData(candleCache.map(b => ({ time: b._timeSec, value: Number(b.macd || 0) })));
      deaLine.setData(candleCache.map(b => ({ time: b._timeSec, value: Number(b.macdSignal || 0) })));
    }
    setTimeout(resizeCharts, 60);
  });

  // initial hide
  document.getElementById('macd-chart').style.display = 'none';
  document.getElementById('volume-chart').style.display = 'none';
  setTimeout(resizeCharts, 80);

  /* ===============================
     Interaction detection (single chart crosshair)
  =============================== */
  priceChart.subscribeCrosshairMove(() => {
    isUserInteracting = true;
    autoScroll = false;
  });
  priceChart.timeScale().subscribeVisibleTimeRangeChange(() => {
    isUserInteracting = true;
    autoScroll = false;
  });

  let userIdleTimer = null;
  function startUserInteraction() {
    isUserInteracting = true;
    autoScroll = false;
    if (userIdleTimer) { clearTimeout(userIdleTimer); userIdleTimer = null; }
  }
  function endUserInteractionWithDelay(ms = 8000) {
    if (userIdleTimer) clearTimeout(userIdleTimer);
    userIdleTimer = setTimeout(() => {
      isUserInteracting = false;
      // autoScroll = true; // optionally re-enable after idle
    }, ms);
  }
  ['mousedown', 'touchstart'].forEach(ev => document.addEventListener(ev, startUserInteraction, { passive: true }));
  ['mouseup', 'touchend', 'touchcancel'].forEach(ev => document.addEventListener(ev, () => endUserInteractionWithDelay(8000), { passive: true }));

  /* ===============================
     Resize handling
  =============================== */
  window.addEventListener('resize', resizeCharts);
  setTimeout(resizeCharts, 60);

  /* ===============================
     Load symbols + candles (same endpoints)
  =============================== */
  async function loadSymbols() {
    try {
      const r = await fetch(apiBase + '/symbols');
      const j = await r.json();
      symbolSelect.innerHTML = j.symbols.map(s => `<option value="${s}">${s}</option>`).join('');
      if (j.symbols.length) symbolSelect.value = j.symbols[0];
    } catch (e) { console.error(e) }
  }

  async function loadCandles() {
    const symbol = symbolSelect.value;
    const tf = tfSelect.value;
    if (!symbol) return;
    status.textContent = `Loading ${symbol} ${tf}...`;
    try {
      const r = await fetch(`${apiBase}/candles?symbol=${symbol}&tf=${tf}&limit=500`);
      const j = await r.json();
      const bars = j.bars || [];

      candleCache = bars.map((b, i) => {
        const epochMs = (b && b.bucketOpenTime) ? Number(b.bucketOpenTime) : epochForChart(b);
        return { ...b, __index: i, _epochMs: epochMs, _timeSec: Math.floor(epochMs / 1000) };
      });

      timesSec = candleCache.map(b => b._timeSec);

      // set data for series
      candleSeries.setData(candleCache.map(b => ({ time: b._timeSec, open: +b.open, high: +b.high, low: +b.low, close: +b.close })));

      // volume on volumeChart
      volumeSeries.setData(candleCache.map(b => ({ time: b._timeSec, value: Number(b.volume || 0), color: Number(b.close) >= Number(b.open) ? '#0ecb81' : '#f6465d' })));

      // macd on macdChart
      let prevHist = 0;
      macdHist.setData(candleCache.map(b => {
        const v = Number(b.macdHist || 0);
        const color = v >= 0 ? (v >= prevHist ? '#0ecb81' : 'rgba(14,203,129,0.4)') : (v <= prevHist ? '#f6465d' : 'rgba(246,70,93,0.4)');
        prevHist = v;
        return { time: b._timeSec, value: v, color };
      }));
      difLine.setData(candleCache.map(b => ({ time: b._timeSec, value: Number(b.macd || 0) })));
      deaLine.setData(candleCache.map(b => ({ time: b._timeSec, value: Number(b.macdSignal || 0) })));

      // fit priceChart content and replicate range to other charts
      try {
        priceChart.timeScale().fitContent();
        const vr = priceChart.timeScale().getVisibleRange();
        if (vr) {
          macdChart.timeScale().setVisibleRange(vr);
          volumeChart.timeScale().setVisibleRange(vr);
        }
      } catch (e) { /* ignore */ }

      status.textContent = `Loaded ${candleCache.length} bars (${symbol} ${tf})`;
      setTimeout(() => { positionVerticalLineForIndex(activeIndex); }, 80);
    } catch (e) {
      console.error(e);
      status.textContent = 'Load error';
    }
  }

  reloadBtn.onclick = loadCandles;
  symbolSelect.onchange = loadCandles;
  tfSelect.onchange = loadCandles;

  await loadSymbols();
  await loadCandles();

  /* ===============================
     Legend / Hover data helper (single chart)
  =============================== */
  function updateLegendForIndex(idx) {
    if (idx == null || idx < 0 || idx >= candleCache.length) return;
    const c = candleCache[idx];
    const open = Number(c.open).toFixed(4);
    const high = Number(c.high).toFixed(4);
    const low = Number(c.low).toFixed(4);
    const close = Number(c.close).toFixed(4);
    const prevClose = idx > 0 ? Number(candleCache[idx - 1].close) : Number(c.open);
    const change = (((close - prevClose) / prevClose) * 100).toFixed(2);
    const vol = Number(c.volume || 0);
    const volStr = vol >= 1e6 ? (vol / 1e6).toFixed(2) + 'M' : vol >= 1e3 ? (vol / 1e3).toFixed(1) + 'k' : String(vol);

    const dateStr = new Date(c._epochMs).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });

    document.getElementById('legend').innerHTML = `
      ${dateStr} &nbsp;&nbsp;
      O: <b>${open}</b>
      H: <b>${high}</b>
      L: <b>${low}</b>
      C: <b>${close}</b>
      CHG: <b style="color:${change >= 0 ? '#0ecb81' : '#f6465d'}">${change}%</b>
      &nbsp; VOL: <b>${volStr}</b>
    `;
  }

  /* ===============================
     Vertical overlay line + hover box logic (single chart)
  =============================== */
  let activeIndex = null;

  function showVerticalLine() { verticalLine.style.display = 'block'; }
  function hideVerticalLine() { verticalLine.style.display = 'none'; }

  function showHoverBoxAt(evt, idx) {
    if ((!idx && idx !== 0) || idx < 0 || idx >= candleCache.length) { hoverBox.style.display = 'none'; return; }
    const c = candleCache[idx];
    const open = Number(c.open).toFixed(6);
    const high = Number(c.high).toFixed(6);
    const low = Number(c.low).toFixed(6);
    const close = Number(c.close).toFixed(6);
    const prevClose = idx > 0 ? Number(candleCache[idx - 1].close) : Number(c.open);
    const change = (((close - prevClose) / prevClose) * 100).toFixed(2);
    const vol = Number(c.volume || 0);
    const volStr = vol >= 1e6 ? (vol / 1e6).toFixed(2) + 'M' : vol >= 1e3 ? (vol / 1e3).toFixed(1) + 'K' : String(vol);

    hoverBox.innerHTML = `
     <b>${new Date(c._epochMs).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false })}</b><br/>
      O: ${open}<br/>
      H: ${high}<br/>
      L: ${low}<br/>
      C: ${close}<br/>
      <span style="color:${change >= 0 ? '#0ecb81' : '#f6465d'}">CHG: ${change}%</span><br/>
      VOL: ${volStr}
    `;

    const padding = 12;
    let left = evt.clientX + 14;
    let top = evt.clientY + 14;
    const boxRect = hoverBox.getBoundingClientRect();
    if (left + boxRect.width + padding > window.innerWidth) left = evt.clientX - boxRect.width - 20;
    if (top + boxRect.height + padding > window.innerHeight) top = evt.clientY - boxRect.height - 20;
    hoverBox.style.left = `${left}px`;
    hoverBox.style.top = `${top}px`;
    hoverBox.style.display = 'block';
  }

  function hideHoverBox() { hoverBox.style.display = 'none'; }

  function positionVerticalLineForIndex(idx) {
    if (idx == null || idx < 0 || idx >= candleCache.length) { hideVerticalLine(); hideHoverBox(); activeIndex = null; return; }
    const t = candleCache[idx]._timeSec;

    let xCanvas;
    try { xCanvas = priceChart.timeScale().timeToCoordinate(t); } catch { xCanvas = null; }

    if (xCanvas == null || isNaN(xCanvas)) {
      hideVerticalLine();
      return;
    }
    const rect = pricePaneDiv.getBoundingClientRect();
    const screenX = rect.left + xCanvas;

    verticalLine.style.left = `${Math.round(screenX)}px`;

    const top = pricePaneDiv.getBoundingClientRect().top;
    const bottom = pricePaneDiv.getBoundingClientRect().bottom;

    verticalLine.style.top = `${top}px`;
    verticalLine.style.height = `${Math.max(20, bottom - top)}px`;
    showVerticalLine();
  }

  function onPaneMouseMove(evt) {
    const rect = pricePaneDiv.getBoundingClientRect();
    const x = evt.clientX - rect.left;

    let time;
    try {
      time = priceChart.timeScale().coordinateToTime(x);
    } catch {
      return;
    }
    if (time == null) return;

    const timeSec =
      typeof time === 'number'
        ? Math.floor(time)
        : Math.floor(new Date(time).getTime() / 1000);

    const idx = nearestIndexByTime(timesSec, timeSec);
    if (idx === -1) {
      hideVerticalLine();
      hideHoverBox();
      activeIndex = null;
      return;
    }

    activeIndex = idx;
    positionVerticalLineForIndex(idx);
    showHoverBoxAt(evt, idx);
    updateLegendForIndex(idx);
  }

  function onPaneMouseLeave() {
    activeIndex = null;
    hideVerticalLine();
    hideHoverBox();
    document.getElementById('legend').innerHTML = `O: -- H: -- L: -- C: -- CHG: -- VOL: --`;
  }

  // attach only to pricePaneDiv (single chart)
  pricePaneDiv.addEventListener('mousemove', evt => onPaneMouseMove(evt));
  pricePaneDiv.addEventListener('mouseleave', onPaneMouseLeave);
  pricePaneDiv.addEventListener('touchmove', e => {
    const touch = e.touches[0];
    if (!touch) return;
    const simulated = { clientX: touch.clientX, clientY: touch.clientY };
    onPaneMouseMove(simulated);
  }, { passive: true });
  pricePaneDiv.addEventListener('touchend', onPaneMouseLeave);

  /* ===============================
     WEBSOCKET LIVE UPDATE (unchanged)
  =============================== */
  function debounce(fn, ms) {
    let id;
    return (...args) => { clearTimeout(id); id = setTimeout(() => fn(...args), ms); };
  }
  const wsProtocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${wsProtocol}//${location.host}`);
  const debouncedReload = debounce(loadCandles, 800);

  ws.onopen = () => (status.textContent = 'WS connected');
  ws.onmessage = ev => {
    try {
      const msg = JSON.parse(ev.data || '{}');
      if (!msg || !msg.type) return;
      const symbolOk = msg.symbol ? (msg.symbol === symbolSelect.value) : true;
      if (!symbolOk) return;

      if (msg.type === 'kline' && msg.kline) {
        applyIncomingKline(msg.kline);
      } else if (msg.type === 'mini' && msg.kline) {
        applyIncomingKline(msg.kline);
      } else if (msg.type === 'upsert' && Array.isArray(msg.klines)) {
        for (const k of msg.klines) applyIncomingKline(k);
      } else if (msg.type === 'upsert' && msg.bar) {
        applyIncomingKline(msg.bar);
      } else if (msg.type === 'reload') {
        debouncedReload();
      }
    } catch (err) {
      console.error('ws parse', err);
    }
  };

  ws.onclose = () => {
    status.textContent = 'WS disconnected';
    setTimeout(() => location.reload(), 2000);
  };

})();
