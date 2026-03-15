//src/intelligence/Detector.js

/**
 * Detector.js
 * Heuristics to detect incoming raw data shape.
 *
 * Exports:
 *   detect(sample) => 'ohlc' | 'tick' | 'trade' | 'depth' | 'unknown'
 *
 * Designed to run on a single sample message (object).
 */

export function detect(sample) {
    if (!sample || typeof sample !== 'object') return 'unknown';

    // Check common OHLC forms
    // e.g. { time, open, high, low, close, volume? }
    if (
        ('open' in sample && 'high' in sample && 'low' in sample && 'close' in sample) ||
        ('o' in sample && 'h' in sample && 'l' in sample && 'c' in sample)
    ) {
        return 'ohlc';
    }

    // Common trade/tick shapes
    // Binance trade example: { p: "62341.2", q: "0.01", T: 1712345678901 } or { price, qty, time }
    if ('p' in sample && ('q' in sample || 'qty' in sample || 'v' in sample)) return 'trade';
    if ('price' in sample && ('size' in sample || 'qty' in sample || 'volume' in sample)) return 'trade';
    if ('price' in sample && !('open' in sample)) return 'tick';

    // Depth book
    if ('bids' in sample || 'asks' in sample) return 'depth';

    // Timestamp-like messages
    if ('t' in sample || 'T' in sample) {
        // Could be trade (t) or timestamp (T); flame out to trade/tick
        if ('p' in sample || 'price' in sample) return 'trade';
    }

    return 'unknown';
}
