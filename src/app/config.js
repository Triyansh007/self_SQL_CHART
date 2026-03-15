//src/app/confing.js

export const CONFIG = {
    DEFAULT_SYMBOL: 'SIMULATED',
    DEFAULT_TF: 1, // seconds, base timeframe emitted by SimulatedAdapter
    TF_OPTIONS: [1, 60, 300], // 1s, 1min, 5min
    MAX_BASE_CANDLES: 5000, // keep many base candles so we can re-aggregate
    MAX_AGG_CANDLES: 2000,
    BG: '#061018',
    GRID: 'rgba(255,255,255,0.03)',
    TEXT: '#cbd5e1',
    CANDLE_UP: '#26a69a',
    CANDLE_DOWN: '#ef5350'
};
