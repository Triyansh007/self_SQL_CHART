// src/api/intelligenceRoute.js

import { normalize } from '../intelligence/Normalizer.js';
import TickAggregator from '../intelligence/TickAggregator.js';
import QualityScorer from '../intelligence/QualityScorer.js';
import TimeframeDetector from '../intelligence/TimeframeDetector.js';
import IndicatorEngine from '../intelligence/IndicatorEngine.js';

// ⚙️ stateful intelligence components
const aggregator = new TickAggregator();
const tfDetector = new TimeframeDetector();

let lastCandle = null;

export async function intelligenceRoute(req, res) {
    try {
        const input = req.body?.data;

        // 🛡️ input contract guard
        if (!Array.isArray(input)) {
            return res.status(400).json({
                error: 'data must be an array'
            });
        }

        console.log(`📥 Intelligence received ${input.length} raw items`);

        let producedCandle = null;

        // 🔁 normalize + aggregate
        for (const raw of input) {
            const normalized = normalize(raw);
            if (!normalized) continue;

            if (normalized.type === 'tick') {
                aggregator.addTick(normalized.tick);
            }

            if (normalized.type === 'ohlc') {
                producedCandle = normalized.candle;
            }
        }

        // 🕯️ candle source: direct OR aggregated
        const candle = producedCandle || aggregator.flush?.();

        if (!candle) {
            return res.json({
                status: 'waiting',
                message: 'not enough data yet'
            });
        }

        console.log('🕯️ Candle ready for intelligence', {
            o: candle.open,
            h: candle.high,
            l: candle.low,
            c: candle.close
        });

        // 🧠 QUALITY SCORING
        const quality = lastCandle
            ? QualityScorer.score(candle, lastCandle)
            : QualityScorer.score(candle, candle);

        // 🕒 TIMEFRAME DETECTION
        tfDetector.recordTick();
        const tfInfo = tfDetector.detect(quality.score);

        // 📊 INDICATOR SUGGESTION
        const indicators = IndicatorEngine.suggest({
            volatility: quality.volatility,
            trendStrength: quality.bodyRatio,
            noise: quality.wickRatio,
            volumeActivity: quality.volumeScore
        });

        lastCandle = candle;

        // ✅ FINAL RESPONSE
        return res.json({
            status: 'ok',
            ohlc: candle,
            quality,
            timeframe: tfInfo,
            indicators
        });

    } catch (err) {
        console.error('❌ Intelligence failure', err);
        return res.status(500).json({
            error: 'intelligence failure'
        });
    }
}
