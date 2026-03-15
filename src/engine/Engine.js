// src/engine/Engine.js
import DataStore from './DataStore.js';
import Renderer from './Renderer.js';
import { CONFIG } from '../app/config.js';

export default class Engine {
    constructor(chartCanvas, options = {}) {
        this.canvas = chartCanvas;
        this.store = new DataStore(CONFIG.MAX_BASE_CANDLES);
        this.styles = Object.assign({}, CONFIG, options.styles || {});
        this.renderer = new Renderer(this.canvas, this.styles);

        this.running = false;

        this.candleWidth = 8;
        this.spacing = 2;

        this.mouse = { active: false, x: 0, y: 0 };
        this.pan = { dragging: false, startX: 0, offsetCandles: 0 };

        this.timeframe = CONFIG.DEFAULT_TF;
        this.instrument = options.instrument || 'BTCUSDT'; // default instrument id
        this.bridge = options.bridge || null;

        // seeded aggregated cache (when bridge provides aggregated candles)
        this._seedAggCache = null;
        // when seed was set, auto-expire in ms (to not block live feed forever)
        this._seedExpiry = 6_000; // 6s default, tweak per UX

        this._attachEvents();
    }

    _attachEvents() {
        const c = this.canvas.canvas;
        c.addEventListener('mousemove', (ev) => {
            const r = c.getBoundingClientRect();
            this.mouse.x = ev.clientX - r.left;
            this.mouse.y = ev.clientY - r.top;
            this.mouse.active = true;
        });

        c.addEventListener('mouseleave', () => {
            this.mouse.active = false;
        });

        c.addEventListener('wheel', (ev) => {
            ev.preventDefault();
            ev.deltaY > 0 ? this._zoomOut() : this._zoomIn();
        }, { passive: false });
    }

    _zoomIn() { this.candleWidth = Math.min(40, this.candleWidth + 1); }
    _zoomOut() { this.candleWidth = Math.max(2, this.candleWidth - 1); }

    /**
     * Change instrument (e.g. 'EUR_USD' or 'BTCUSDT').
     * Clears store or keeps it depending on your data flow.
     */
    setInstrument(instr) {
        this.instrument = instr;
        // optional: clear store for other instruments to avoid mixing
        // this.store.clearInstrument('DEFAULT');
        // preload history for new instrument if bridge exists
        this._seedAggCache = null;
        this._fetchSeedForCurrentTf();
    }

    setTimeframe(tf) {
        this.timeframe = Number(tf);
        // attempt to prefetch aggregated/historical data from intelligence (if provided)
        this._fetchSeedForCurrentTf();
    }

    async _fetchSeedForCurrentTf() {
        if (!this.bridge) return;
        try {
            const candles = await this.bridge.fetchCandles({
                instrument: this.instrument,
                tf: this.timeframe,
                limit: CONFIG.MAX_AGG_CANDLES
            });
            if (Array.isArray(candles) && candles.length) {
                // store as seed aggregated cache used for immediate rendering
                this._seedAggCache = candles;
                // auto-expire seed after _seedExpiry ms
                setTimeout(() => {
                    this._seedAggCache = null;
                }, this._seedExpiry);
                console.log('Engine: seeded agg cache', this.instrument, this.timeframe, candles.length);
            }
        } catch (err) {
            console.warn('Engine seed fetch failed', err.message);
        }
    }

    /**
     * Called by intelligence (approved candle)
     * Candle may include instrument field. If not, we'll attach current instrument.
     */
    onBaseCandle(candle) {
        if (!candle) return;
        if (!candle.instrument) candle.instrument = this.instrument;
        // add to store
        this.store.addBase(candle);
        // if seed cache exists and is outdated when live candles start arriving, remove seed
        if (this._seedAggCache && candle.time >= (this._seedAggCache[0]?.time || 0)) {
            // live feed arrived — drop seed so future renders show live aggregated data
            this._seedAggCache = null;
        }
    }

    start() {
        if (this.running) return;
        this.running = true;

        const loop = () => {
            if (!this.running) return;

            // prefer seeded agg cache if available (fast UX)
            let agg = null;
            if (this._seedAggCache && this._seedAggCache.length) {
                agg = this._seedAggCache.slice(-CONFIG.MAX_AGG_CANDLES);
            } else {
                // produce aggregated from base store for current instrument
                agg = this.store.getAggregated(this.timeframe, CONFIG.MAX_AGG_CANDLES, this.instrument);
            }

            // render
            this.renderer.render(
                agg,
                this.candleWidth,
                this.spacing,
                0,
                this.mouse
            );

            requestAnimationFrame(loop);
        };

        requestAnimationFrame(loop);
    }

    stop() {
        this.running = false;
    }
}
