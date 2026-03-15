// tests/intelligence.full.test.js

import { normalize } from '../src/intelligence/Normalizer.js';
import TickAggregator from '../src/intelligence/TickAggregator.js';
import IntelligenceCore from '../src/intelligence/intelligenceCore.js';

// -----------------------------
// 🔧 DUMMY ENGINE (chart engine mock)
// -----------------------------
class DummyEngine {
    onBaseCandle(candle) {
        console.log('🧠 INTELLIGENT CANDLE RECEIVED');
        console.log({
            time: candle.time,
            open: candle.open,
            high: candle.high,
            low: candle.low,
            close: candle.close,
            intelligence: candle.intelligence
        });
        console.log('=====================================');
    }
}

// -----------------------------
// 🧠 SETUP INTELLIGENCE
// -----------------------------
const engine = new DummyEngine();
const intelligence = new IntelligenceCore(engine);

const aggregator = new TickAggregator({ baseSeconds: 1 });

// aggregator → intelligence
aggregator.onCandle((baseCandle) => {
    console.log('📊 BASE CANDLE:', baseCandle);
    intelligence.process(baseCandle);
});

// -----------------------------
// 📡 SAMPLE INPUT DATA
// -----------------------------
const now = Date.now();

const samples = [
    // ticks
    { price: 100.2, qty: 0.5, time: now },
    { price: 100.6, qty: 0.3, time: now + 200 },
    { price: 101.1, qty: 0.7, time: now + 600 },
    { price: 101.4, qty: 0.4, time: now + 900 },

    // next second ticks
    { price: 101.8, qty: 0.6, time: now + 1200 },
    { price: 102.2, qty: 0.2, time: now + 1600 },
    { price: 102.6, qty: 0.9, time: now + 1900 },

    // direct OHLC
    {
        time: Math.floor(now / 1000) + 3,
        open: 102,
        high: 104,
        low: 101,
        close: 103.5,
        volume: 240
    }
];

// -----------------------------
// ▶️ FEED DATA
// -----------------------------
for (const s of samples) {
    const out = normalize(s);

    if (!out) continue;

    if (out.type === 'tick') {
        console.log('➡️ TICK:', out.tick);
        aggregator.addTick(out.tick);
    }

    if (out.type === 'ohlc') {
        console.log('➡️ OHLC DIRECT:', out.candle);
        intelligence.process(out.candle);
    }
}
