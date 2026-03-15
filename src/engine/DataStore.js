// src/engine/DataStore.js
// Stores base (1s) candles per-instrument and provides aggregation on demand.

export default class DataStore {
    constructor(maxBase = 10000) {
        this.maxBase = maxBase;
        // Map<string instrument, Array<baseCandle>>
        this.base = new Map();
    }

    _ensure(instr = 'DEFAULT') {
        if (!this.base.has(instr)) this.base.set(instr, []);
        return this.base.get(instr);
    }

    /**
     * Add or upsert a base candle.
     * base candle must include `time` (seconds) and ideally `instrument`.
     */
    addBase(candle) {
        if (!candle || typeof candle.time === 'undefined') return;
        const instr = (candle.instrument || 'DEFAULT').toString();
        const arr = this._ensure(instr);
        const last = arr[arr.length - 1];

        if (last && last.time === candle.time) {
            // update in-place (running candle)
            Object.assign(last, candle);
        } else {
            arr.push(candle);
            if (arr.length > this.maxBase) arr.shift();
        }
    }

    /**
     * Bulk replace range or seed store for instrument.
     * Useful when intelligence returns aggregated candles for a timeframe:
     * you may want to seed engine render with those aggregated candles (as fallback).
     * `candles` must be ascending by time.
     */
    seedInstrument(instr = 'DEFAULT', candles = []) {
        this.base.set(instr.toString(), Array.from(candles).slice(-this.maxBase));
    }

    /**
     * Get aggregated candles for a given timeframe (seconds).
     * Returns ascending array limited by `limit`.
     */
    getAggregated(tf = 60, limit = 1000, instr = 'DEFAULT') {
        const arr = this.base.get(instr) || [];
        if (!arr.length) return [];

        const buckets = new Map();
        for (const c of arr) {
            const t = Math.floor(Number(c.time) / tf) * tf;
            const existing = buckets.get(t);
            if (!existing) {
                buckets.set(t, {
                    time: t,
                    open: c.open,
                    high: c.high,
                    low: c.low,
                    close: c.close,
                    volume: c.volume || 0
                });
            } else {
                existing.high = Math.max(existing.high, c.high);
                existing.low = Math.min(existing.low, c.low);
                existing.close = c.close;
                existing.volume = (existing.volume || 0) + (c.volume || 0);
            }
        }

        const out = Array.from(buckets.values()).sort((a, b) => a.time - b.time);
        return out.slice(-limit);
    }

    /**
     * Get recent base candles ascending
     */
    getBaseRecent(instr = 'DEFAULT', limit = 500) {
        const arr = this.base.get(instr) || [];
        if (!limit) return arr.slice();
        return arr.slice(-limit);
    }

    /**
     * Remove instrument (cleanup)
     */
    clearInstrument(instr = 'DEFAULT') {
        this.base.delete(instr);
    }

    /**
     * Return instruments list
     */
    instruments() {
        return Array.from(this.base.keys());
    }
}
