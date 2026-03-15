//src/intelligence/CandleModel.js

/**
 * CandleModel.js
 * Helpers to create/merge/validate candle objects in canonical shape:
 *
 * Canonical Candle:
 *   { time: <unix_seconds>, open: Number, high: Number, low: Number, close: Number, volume: Number }
 *
 * Exports:
 *   createEmpty(time, price, volume) => candle
 *   mergeTick(candle, tick) => updates candle
 *   finalizeCandle(candle) => returns normalized clone (ensures numbers)
 *   isValidCandle(obj) => boolean
 */

export function toSeconds(t) {
    if (typeof t === 'number') {
        // if timestamp too large -> assume ms
        if (t > 1e12) return Math.floor(t / 1000);
        return Math.floor(t);
    }
    if (typeof t === 'string') {
        const d = new Date(t);
        if (!Number.isNaN(d.getTime())) return Math.floor(d.getTime() / 1000);
        const parsed = Number(t);
        if (!Number.isNaN(parsed)) return toSeconds(parsed);
    }
    return null;
}

export function createEmpty(timeSec, price = 0, volume = 0) {
    const ts = toSeconds(timeSec);
    return {
        time: ts,
        open: Number(price),
        high: Number(price),
        low: Number(price),
        close: Number(price),
        volume: Number(volume || 0)
    };
}

export function mergeTick(candle, tick) {
    // tick: { time (sec or ms or ISO), price, volume }
    const t = toSeconds(tick.time);
    if (t == null) return candle;

    // Ensure candle time aligns (we assume candle.time already set correctly)
    if (!('time' in candle) || candle.time == null) candle.time = t;

    const price = Number(tick.price);
    const vol = Number(tick.volume || tick.qty || tick.size || 0);

    if (Number.isNaN(price)) return candle;

    if (!('open' in candle) || candle.open == null) candle.open = price;
    candle.high = Math.max(candle.high == null ? price : candle.high, price);
    candle.low = Math.min(candle.low == null ? price : candle.low, price);
    candle.close = price;
    candle.volume = (Number(candle.volume) || 0) + (Number.isFinite(vol) ? vol : 0);
    return candle;
}

export function finalizeCandle(c) {
    return {
        time: toSeconds(c.time),
        open: Number(c.open),
        high: Number(c.high),
        low: Number(c.low),
        close: Number(c.close),
        volume: Number(c.volume || 0)
    };
}

export function isValidCandle(obj) {
    if (!obj || typeof obj !== 'object') return false;
    const required = ['time', 'open', 'high', 'low', 'close'];
    for (const k of required) {
        if (!(k in obj) || obj[k] === null || obj[k] === undefined || Number.isNaN(Number(obj[k]))) return false;
    }
    return true;
}
