//src/intelligence/MarketContext.js
/**
 * MarketContext.js
 *
 * Take recent candles (array, ascending by time) and infer market mode (trend, range, spike, dead).
 *
 * API:
 *   const ctx = new MarketContext();
 *   const info = ctx.detect(candles);
 *
 * info:
 * {
 *   mode: 'trend'|'range'|'spike'|'dead',
 *   confidence: 0..1,
 *   metrics: { slope, shortSMA, longSMA, volatility, bodyRatio }
 * }
 */

export default class MarketContext {
    constructor(opts = {}) {
        this.shortWindow = opts.shortWindow || 8;
        this.longWindow = opts.longWindow || 34;
        this.volWindow = opts.volWindow || 20;
        this.minCandles = opts.minCandles || Math.max(this.longWindow, 10);
    }

    _lastN(arr, n) {
        return arr.slice(Math.max(0, arr.length - n));
    }

    _sma(values) {
        if (!values.length) return 0;
        return values.reduce((a, b) => a + b, 0) / values.length;
    }

    _slope(values) {
        // simple linear slope (least squares) normalized by average price
        if (values.length < 2) return 0;
        const n = values.length;
        const xs = values.map((_, i) => i);
        const ys = values;
        const xMean = (n - 1) / 2;
        const yMean = this._sma(ys);
        let num = 0, den = 0;
        for (let i = 0; i < n; i++) {
            num += (xs[i] - xMean) * (ys[i] - yMean);
            den += Math.pow(xs[i] - xMean, 2);
        }
        const slope = den === 0 ? 0 : num / den;
        // normalize slope by yMean to be relative
        return yMean ? slope / yMean : slope;
    }

    detect(candles = []) {
        if (!Array.isArray(candles) || candles.length < this.minCandles) {
            return { mode: 'dead', confidence: 0.3, metrics: { reason: 'not_enough_data' } };
        }

        // extract closes and bodies
        const closes = candles.map(c => Number(c.close ?? c.c));
        const highs = candles.map(c => Number(c.high ?? c.h));
        const lows = candles.map(c => Number(c.low ?? c.l));
        const bodies = candles.map(c => Math.abs((c.close ?? c.c) - (c.open ?? c.o)));

        const shortCloses = this._lastN(closes, this.shortWindow);
        const longCloses = this._lastN(closes, this.longWindow);

        const shortSMA = this._sma(shortCloses);
        const longSMA = this._sma(longCloses);

        const slope = this._slope(longCloses); // normalized slope

        // volatility: avg(high-low)/avg(close)
        const volWindow = this._lastN(candles.map((c, i) => (highs[i] - lows[i]) / (closes[i] || 1)), this.volWindow);
        const volatility = this._sma(volWindow);

        // body ratio: avg(body) / avg(range)
        const avgBody = this._sma(bodies);
        const ranges = candles.map((c, i) => highs[i] - lows[i]);
        const avgRange = this._sma(ranges) || 1;
        const bodyRatio = avgBody / avgRange;

        // simple spike detection: if latest range >> historical
        const latestRange = ranges[ranges.length - 1] || 0;
        const histAvgRange = this._sma(this._lastN(ranges, Math.max(5, this.volWindow)));
        const spike = histAvgRange && (latestRange > histAvgRange * 3);

        // decision heuristics
        const reasonParts = [];
        let mode = 'range';
        let confidence = 0.5;

        if (spike || volatility > 0.02) {
            reasonParts.push('high volatility or spike');
            mode = 'spike';
            confidence = Math.min(0.95, 0.6 + Math.min(0.35, volatility * 20));
        } else {
            // trend detection: significant slope + SMA separation
            const smaDiff = Math.abs(shortSMA - longSMA) / (longSMA || 1);
            if (Math.abs(slope) > 0.002 || smaDiff > 0.002) {
                reasonParts.push('sustained slope / SMA separation');
                mode = 'trend';
                confidence = Math.min(0.95, 0.5 + Math.min(0.45, Math.abs(slope) * 60 + smaDiff * 50));
            } else {
                reasonParts.push('low slope, stable ranges');
                mode = 'range';
                confidence = Math.min(0.9, 0.6 - Math.min(0.5, volatility * 10));
            }
        }

        // penalty for very small bodies (choppiness)
        if (bodyRatio < 0.15) {
            confidence *= 0.9;
            reasonParts.push('small bodies (choppy)');
        }

        return {
            mode,
            confidence: Number(Math.max(0, Math.min(1, confidence)).toFixed(3)),
            metrics: {
                slope: Number(slope.toFixed(6)),
                shortSMA: Number(shortSMA.toFixed(5)),
                longSMA: Number(longSMA.toFixed(5)),
                volatility: Number(volatility.toFixed(6)),
                bodyRatio: Number(bodyRatio.toFixed(4)),
                spike: !!spike
            },
            reason: reasonParts.join(', ')
        };
    }
}
