//src/intelligence/Normalizer.js

/**
 * Normalizer.js
 *
 * Converts a raw message (from any adapter) into:
 *  - { type: 'ohlc', candle: {...} }   OR
 *  - { type: 'tick', tick: { time, price, volume } }
 *
 * Use:
 *   const out = normalize(raw);
 *   if (out.type === 'tick') tickAggregator.addTick(out.tick);
 *   if (out.type === 'ohlc') engine.onBaseCandle(out.candle) // or push to store
 *
 * Robust to: ISO strings, ms timestamps, numeric seconds.
 */

import { detect } from './Detector.js';
import { toSeconds, createEmpty, mergeTick, finalizeCandle, isValidCandle } from './CandleModel.js';

function parseNumber(v) {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
}

export function normalize(raw) {
    if (!raw || typeof raw !== 'object') return { type: 'unknown', raw };

    const kind = detect(raw);

    // 1) Already OHLC
    if (kind === 'ohlc') {
        // Support common key names: time, t, T, timestamp; open / o; high / h; low / l; close / c; volume / v
        const time = raw.time ?? raw.openTime ?? raw.t ?? raw.T ?? raw.timestamp;
        const open = raw.open ?? raw.o;
        const high = raw.high ?? raw.h;
        const low = raw.low ?? raw.l;
        const close = raw.close ?? raw.c;
        const volume = raw.volume ?? raw.v ?? raw.qty ?? raw.vol;

        const cand = {
            time: toSeconds(time),
            open: parseNumber(open),
            high: parseNumber(high),
            low: parseNumber(low),
            close: parseNumber(close),
            volume: parseNumber(volume) || 0
        };

        if (isValidCandle(cand)) {
            return { type: 'ohlc', candle: finalizeCandle(cand) };
        } else {
            return { type: 'unknown', raw };
        }
    }

    // 2) Trade / tick
    if (kind === 'trade' || kind === 'tick') {
        // Many shapes: { p, q, T }, { price, qty, time }, { price, volume, t }
        let price = raw.price ?? raw.p ?? raw.P ?? raw.lastPrice ?? raw.trade_price;
        let volume = raw.volume ?? raw.v ?? raw.q ?? raw.qty ?? raw.size;
        let time = raw.time ?? raw.t ?? raw.T ?? raw.timestamp;

        // If trade arrays (e.g. [price, qty, time]) allow detection
        if (!price && Array.isArray(raw) && raw.length >= 2) {
            price = raw[0];
            volume = raw[1];
            time = raw[2];
        }

        price = parseNumber(price);
        volume = parseFloat(volume) || 0;
        const timeSec = toSeconds(time) ?? Math.floor(Date.now() / 1000);

        if (price == null) return { type: 'unknown', raw };

        return { type: 'tick', tick: { time: timeSec, price, volume } };
    }

    // 3) Depth (not implemented fully here) — we fallback to unknown
    if (kind === 'depth') {
        // depth requires special handling (orderbook snapshots) -> often used for footprint charts
        return { type: 'depth', raw };
    }

    return { type: 'unknown', raw };
}
