// src/intelligence/QualityScorer.js
// Rates candle quality between 0 → 1

export default class QualityScorer {
    static score(candle, prevCandle = null) {
        if (!candle || candle.high <= candle.low) {
            return { score: 0, reason: 'invalid-candle' };
        }

        const body = Math.abs(candle.close - candle.open);
        const range = candle.high - candle.low;

        const upperWick = candle.high - Math.max(candle.open, candle.close);
        const lowerWick = Math.min(candle.open, candle.close) - candle.low;

        const wickRatio = (upperWick + lowerWick) / range;
        const bodyRatio = body / range;

        // volatility (relative)
        let volatility = range / Math.max(1e-6, candle.open);

        // gap detection
        let gap = false;
        if (prevCandle) {
            const gapSize = Math.abs(candle.open - prevCandle.close);
            gap = gapSize > prevCandle.close * 0.01;
        }

        // base score
        let score = 1;

        // penalties
        if (wickRatio > 0.7) score -= 0.3;      // noisy
        if (bodyRatio < 0.2) score -= 0.2;      // weak conviction
        if (volatility > 0.02) score -= 0.2;    // too wild
        if (gap) score -= 0.3;

        score = Math.max(0, Math.min(1, score));

        return {
            score,
            volatility,
            wickRatio,
            bodyRatio,
            gap
        };
    }
}
