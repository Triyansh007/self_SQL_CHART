// src/adapters/SmartAdapter.js
import { normalize } from '../intelligence/Normalizer.js';
import TickAggregator from '../intelligence/TickAggregator.js';
import IntelligenceCore from '../intelligence/intelligenceCore.js';

export default class SmartAdapter {
    constructor(engine, { baseSeconds = 1 } = {}) {
        this.engine = engine;

        // 🧠 intelligence layer (DECISION MAKER)
        this.intelligence = new IntelligenceCore(engine);

        // ⏱ tick → base candle aggregator
        this.aggregator = new TickAggregator({ baseSeconds });

        // when aggregator emits base candle → intelligence decides
        this.aggregator.onCandle((candle) => {
            this._handleBaseCandle(candle);
        });
    }

    /**
     * Central candle entry point (after aggregation)
     */
    _handleBaseCandle(candle) {
        if (!candle) return;

        // 🔥 DO NOT send directly to engine
        this.intelligence.process(candle); // Pass to intelligence
    }

    /**
     * RAW DATA ENTRY (ANY FORMAT)
     */
    push(raw) {
        const out = normalize(raw);
        if (!out) return;

        // 🟡 tick data
        if (out.type === 'tick') {
            this.aggregator.addTick(out.tick);
            return;
        }

        // 🟢 already-formed candle
        if (out.type === 'ohlc') {
            this._handleBaseCandle(out.candle); // Pass OHLC directly to intelligence
            return;
        }

        console.warn('⚠️ SmartAdapter: Unknown data format', raw);
    }

    /**
     * Optional: stop adapter safely
     */
    stop() {
        if (this.aggregator?.stop) {
            this.aggregator.stop();
        }
    }
}
