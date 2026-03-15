//src/intelligence/SmoothingEngine.js

/**
 * SmoothingEngine.js
 *
 * Utility transforms:
 *  - heikinAshi(candles)
 *  - emaSmooth(closes, period)
 *  - mergeCandles(candles, targetSeconds)
 *
 * Notes:
 *  - Input candles: ascending by time; fields: { time|start|timestamp, open, high, low, close, volume }
 *  - mergeCandles will preserve instrument/timeframe by generating new start fields (ISO strings)
 */

function toSeconds(t) {
    if (typeof t === 'number') return Math.floor(t);
    const n = Date.parse(String(t));
    if (!Number.isFinite(n)) return null;
    return Math.floor(n / 1000);
}

function fromSeconds(s) {
    return new Date(s * 1000).toISOString();
}

export default class SmoothingEngine {
    constructor(opts = {}) {
        this.minCandleCount = opts.minCandleCount || 3;
    }

    /**
     * Convert OHLC -> Heikin-Ashi candles (returns new array)
     */
    heikinAshi(candles = []) {
        if (!Array.isArray(candles) || candles.length < 1) return [];
        const out = [];
        let prevHA = null;
        for (let i = 0; i < candles.length; i++) {
            const c = candles[i];
            const o = Number(c.open ?? c.o);
            const h = Number(c.high ?? c.h);
            const l = Number(c.low ?? c.l);
            const cl = Number(c.close ?? c.c);

            const haClose = (o + h + l + cl) / 4;
            const haOpen = prevHA ? (prevHA.open + prevHA.close) / 2 : (o + cl) / 2;
            const haHigh = Math.max(h, haOpen, haClose);
            const haLow = Math.min(l, haOpen, haClose);

            const ha = {
                time: c.time ?? c.start ?? c.timestamp,
                open: Number(haOpen.toFixed(8)),
                high: Number(haHigh.toFixed(8)),
                low: Number(haLow.toFixed(8)),
                close: Number(haClose.toFixed(8)),
                volume: c.volume ?? c.v ?? 0
            };
            out.push(ha);
            prevHA = ha;
        }
        return out;
    }

    /**
     * Simple EMA smoothing over close prices.
     * returns array of objects {time, ema}
     */
    emaSeries(candles = [], period = 9) {
        const closes = candles.map(c => Number(c.close ?? c.c));
        const out = [];
        if (!closes.length) return out;
        const k = 2 / (period + 1);
        let prev = closes[0];
        for (let i = 0; i < closes.length; i++) {
            const v = closes[i];
            prev = i === 0 ? v : (v * k + prev * (1 - k));
            out.push({ time: candles[i].time ?? candles[i].start, ema: Number(prev.toFixed(8)) });
        }
        return out;
    }

    /**
     * Merge candles into targetSeconds buckets.
     * Useful to compress 1s → 5s/15s etc.
     *
     * Returns ascending array of merged candles with 'start' ISO time.
     */
    mergeCandles(candles = [], targetSeconds = 60) {
        if (!Array.isArray(candles) || candles.length === 0) return [];

        // assume candle.time or start is seconds or ISO
        const map = new Map();
        for (const c of candles) {
            const ts = toSeconds(c.time ?? c.start ?? c.timestamp);
            if (ts == null) continue;
            const key = Math.floor(ts / targetSeconds) * targetSeconds;
            const existing = map.get(key);
            if (!existing) {
                map.set(key, {
                    start: fromSeconds(key),
                    open: Number(c.open ?? c.o),
                    high: Number(c.high ?? c.h),
                    low: Number(c.low ?? c.l),
                    close: Number(c.close ?? c.c),
                    volume: Number(c.volume ?? c.v ?? 0)
                });
            } else {
                existing.high = Math.max(existing.high, Number(c.high ?? c.h));
                existing.low = Math.min(existing.low, Number(c.low ?? c.l));
                existing.close = Number(c.close ?? c.c);
                existing.volume += Number(c.volume ?? c.v ?? 0);
            }
        }

        // convert map -> sorted array
        const arr = Array.from(map.entries()).sort((a, b) => a[0] - b[0]).map(([k, v]) => v);
        return arr;
    }
}
