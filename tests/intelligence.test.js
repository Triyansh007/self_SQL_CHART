
// tests/intelligence.test.js
import { normalize } from '../src/intelligence/Normalizer.js';
import TickAggregator from '../src/intelligence/TickAggregator.js';
import QualityScorer from '../src/intelligence/QualityScorer.js';
import IndicatorEngine from '../src/intelligence/IndicatorEngine.js';

const agg = new TickAggregator({ baseSeconds: 1 });

let lastCandle = null;

agg.onCandle((c) => {
    console.log('BASE CANDLE:', c);

    if (lastCandle) {
        const quality = QualityScorer.score(c, lastCandle);
        console.log('QUALITY:', quality);

        const indicators = IndicatorEngine.suggest({
            volatility: quality.volatility,
            trendStrength: quality.bodyRatio,
            noise: quality.wickRatio,
            volumeActivity: quality.volumeScore
        });

        console.log('SUGGESTED INDICATORS:', indicators);
        console.log('----------------------------------');
    }

    lastCandle = c;
});

const samples = [
    { price: 100.2, qty: 0.5, time: Date.now() },
    { price: 100.6, qty: 0.3, time: Date.now() + 300 },
    { price: 101.1, qty: 0.7, time: Date.now() + 700 },

    {
        time: Math.floor(Date.now() / 1000),
        open: 99,
        high: 101,
        low: 98,
        close: 100.5,
        volume: 123
    }
];

for (const s of samples) {
    const out = normalize(s);

    if (out?.type === 'tick') {
        agg.addTick(out.tick);
    }

    if (out?.type === 'ohlc') {
        console.log('OHLC direct:', out.candle);
    }
}
