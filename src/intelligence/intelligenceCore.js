// src/intelligence/IntelligenceCore.js

import DataHealthMonitor from './DataHealthMonitor.js';
import MarketContext from './MarketContext.js';
import SmoothingEngine from './SmoothingEngine.js';
import IntelligenceMemory from './IntelligenceMemory.js';

export default class IntelligenceCore {
    constructor(engine) {
        this.engine = engine;

        // ring buffer of base candles
        this.buffer = [];
        this.MAX_BUFFER = 500;

        // 🧠 intelligence sub-systems
        this.health = new DataHealthMonitor({ expectedIntervalSec: 1 });
        this.context = new MarketContext();
        this.smoother = new SmoothingEngine();
        this.memory = new IntelligenceMemory();
    }

    /**
     * Entry point for every BASE candle (1s)
     */
    process(baseCandle) {
        if (!baseCandle) return;

        // 1️⃣ store candle
        this.buffer.push(baseCandle);
        if (this.buffer.length > this.MAX_BUFFER) {
            this.buffer.shift();
        }

        // 2️⃣ minimum data requirement
        if (this.buffer.length < 20) return;

        const batch = this.buffer.slice(-50);

        // 3️⃣ DATA HEALTH CHECK
        const healthReport = this.health.analyze(batch);
        if (healthReport.health === 'bad') {
            // noisy / broken feed → ignore
            return;
        }

        // 4️⃣ MARKET CONTEXT DETECTION
        const market = this.context.detect(batch);
        // market = { mode, metrics }

        // 5️⃣ OPTIONAL SMOOTHING
        let candlesForDecision = batch;
        if (market.mode === 'trend') {
            candlesForDecision = this.smoother.heikinAshi(batch);
        }

        const last = candlesForDecision.at(-1);
        const prev = candlesForDecision.at(-2);
        if (!last || !prev) return;

        // 6️⃣ BASIC INTELLIGENCE FILTER (example)
        const range = last.high - last.low;
        if (range <= 0) return;

        // 7️⃣ LEARN INTO MEMORY
        this.memory.learn(
            null,
            {
                volatility: market.metrics.volatility,
                bodyRatio: market.metrics.bodyRatio,
                wickRatio: market.metrics.wickRatio
            },
            {
                bestTf: market.mode === 'trend' ? 60 : 300,
                indicators: market.mode === 'trend'
                    ? ['EMA(9,21)']
                    : ['RSI(14)']
            }
        );

        // 8️⃣ MEMORY SUGGESTION
        const memorySuggestion = this.memory.suggestFromMemory({
            volatility: market.metrics.volatility,
            bodyRatio: market.metrics.bodyRatio,
            wickRatio: market.metrics.wickRatio
        });

        // 9️⃣ FINAL APPROVED CANDLE → ENGINE
        this.engine.onBaseCandle({
            ...baseCandle,
            intelligence: {
                health: healthReport,
                market,
                memory: memorySuggestion
            }
        });
    }
}
