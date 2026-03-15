//src/intelligence/TickAggregator.js

/**
 * TickAggregator.js
 *
 * Simple incremental aggregator that turns normalized ticks into base-second candles
 * and emits completed base-second candles via a callback.
 *
 * Usage:
 *   const agg = new TickAggregator();
 *   agg.onCandle(c => engine.onBaseCandle(c));
 *   agg.addTick({ time: 1712345678, price: 123.45, volume: 0.2 });
 *
 * Behavior:
 *   - Buckets ticks into floor(time / baseSeconds) keys (baseSeconds configurable)
 *   - When a tick arrives that belongs to a future bucket, the previous bucket(s)
 *     are finalized & emitted.
 *
 * Implementation notes:
 *   - Time unit used: seconds (integer)
 *   - Keeps an optional sliding cache of recent base candles
 */

import { createEmpty, mergeTick, finalizeCandle, toSeconds } from './CandleModel.js';

export default class TickAggregator {
    /**
     * @param {Object} opts
     *   baseSeconds: bucket size (default 1 second)
     *   maxCache: how many base candles to keep in memory
     */
    constructor({ baseSeconds = 1, maxCache = 5000 } = {}) {
        this.baseSeconds = baseSeconds;
        this.maxCache = maxCache;
        this.buckets = new Map(); // key => candle being built
        this.completed = []; // array of finalized candles (ascending by time)
        this.handlers = [];
        this.latestEmittedTime = null;
    }

    onCandle(fn) {
        if (typeof fn === 'function') this.handlers.push(fn);
    }

    _emit(candle) {
        if (!candle) return;
        this.completed.push(candle);
        if (this.completed.length > this.maxCache) this.completed.shift();
        this.latestEmittedTime = candle.time;
        for (const h of this.handlers) {
            try { h(candle); } catch (e) { /* ignore handler errors */ }
        }
    }

    // Add one normalized tick: {time: seconds, price, volume}
    addTick(tick) {
        const t = toSeconds(tick.time);
        if (t == null) return;

        const bucketKey = Math.floor(t / this.baseSeconds) * this.baseSeconds;

        // Create or update bucket
        let current = this.buckets.get(bucketKey);
        if (!current) {
            current = createEmpty(bucketKey, tick.price, tick.volume);
            this.buckets.set(bucketKey, current);
        } else {
            mergeTick(current, tick);
        }

        // finalize any older buckets (all keys < bucketKey)
        const toFinalize = [];
        for (const [k] of this.buckets) {
            if (k < bucketKey) toFinalize.push(k);
        }
        toFinalize.sort((a, b) => a - b);
        for (const k of toFinalize) {
            const finished = finalizeCandle(this.buckets.get(k));
            this.buckets.delete(k);
            // emit
            this._emit(finished);
        }

        // Additionally, if there are no newer ticks for some time, you may want to finalize current
        // For simplicity we finalize only when a future tick arrives.
    }

    // Optional: get recent completed candles (ascending)
    getCompleted(limit = 500) {
        if (limit <= 0) return [];
        return this.completed.slice(-limit);
    }
}
