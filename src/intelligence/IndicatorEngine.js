// src/intelligence/IndicatorEngine.js

// src/intelligence/IndicatorEngine.js
// Indicator suggestion engine (brain layer)
// Input: market characteristics
// Output: list of suggested indicators with reasons

export default class IndicatorEngine {
    static suggest({
        volatility = 0,
        trendStrength = 0,
        noise = 0,
        volumeActivity = 0
    } = {}) {

        const indicators = [];

        // -----------------------------
        // 1️⃣ STRONG TREND DETECTION
        // -----------------------------
        if (trendStrength > 0.6 && volatility > 0.4) {
            indicators.push({
                type: 'EMA',
                params: [9, 21],
                reason: 'strong directional trend with momentum'
            });
        }

        // -----------------------------
        // 2️⃣ RANGE / SIDEWAYS MARKET
        // -----------------------------
        if (trendStrength < 0.3 && noise < 0.4) {
            indicators.push({
                type: 'RSI',
                params: [14],
                reason: 'range-bound market, mean reversion likely'
            });
        }

        // -----------------------------
        // 3️⃣ HIGH VOLATILITY ZONE
        // -----------------------------
        if (volatility > 0.7) {
            indicators.push({
                type: 'ATR',
                params: [14],
                reason: 'high volatility — risk and stop sizing needed'
            });
        }

        // -----------------------------
        // 4️⃣ VOLUME + TREND CONFIRMATION
        // -----------------------------
        if (trendStrength > 0.5 && volumeActivity > 0.5) {
            indicators.push({
                type: 'VWAP',
                params: [],
                reason: 'trend supported by volume'
            });
        }

        // -----------------------------
        // 5️⃣ NOISY / CHOPPY MARKET
        // -----------------------------
        if (noise > 0.6) {
            indicators.push({
                type: 'SMA',
                params: [20],
                reason: 'market is noisy — smoothing required'
            });
        }

        // -----------------------------
        // 6️⃣ DEFAULT FALLBACK (VERY IMPORTANT)
        // -----------------------------
        if (indicators.length === 0) {
            indicators.push({
                type: 'SMA',
                params: [50],
                reason: 'no strong structure detected — neutral baseline'
            });
        }

        return indicators;
    }
}
