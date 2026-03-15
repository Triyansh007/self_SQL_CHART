// src/storePublisher.js
import fs from 'fs';
import axios from 'axios';

const INTERVAL_MAP = {
    '1m': 60,
    '5m': 300,
    '15m': 900,
    '30m': 1800,
    '1h': 3600,
    '4h': 14400
};

/**
 * createStorePublisher({ HISTORY, broadcaster, intelUrl, opts })
 *
 * HISTORY: Map used by your app (key = `${instrument}|${tf}`)
 * broadcaster: object with broadcast(msg) and broadcastAll(msg)
 * intelUrl: optional URL where to POST intelligence batches
 *
 * opts:
 *   - maxHistory (default 20000) : maximum candles to keep per series
 *   - batchSize  (default 1000)  : how many candles to send per intelligence POST
 *   - batchDelay (default 20ms)  : delay between batches to avoid spikes
 */
export function createStorePublisher({
    HISTORY,
    broadcaster,
    intelUrl = null,
    opts = {}
} = {}) {
    const MAX_HISTORY = opts.maxHistory || 20000;
    const BATCH_SIZE = opts.batchSize || 10000;
    const BATCH_DELAY_MS = typeof opts.batchDelay === 'number' ? opts.batchDelay : 20;

    function parseSymbolFromFilename(filename) {
        const name = filename.replace(/\.[^.]+$/, '');
        const parts = name.split('_');
        const interval = parts.pop();
        const symbol = parts.join('_');
        return { symbol, interval };
    }

    function toInstrument(symbol) {
        return symbol.replace('/', '_').toUpperCase();
    }

    function intervalToSeconds(interval) {
        if (!interval) return 60;
        if (INTERVAL_MAP[interval]) return INTERVAL_MAP[interval];
        const m = /^(\d+)(m|h|d)$/.exec(interval);
        if (!m) return 60;
        const n = Number(m[1]), unit = m[2];
        if (unit === 'm') return n * 60;
        if (unit === 'h') return n * 3600;
        if (unit === 'd') return n * 86400;
        return 60;
    }

    /**
     * Efficient merge:
     * - Build a Map keyed by start timestamp ISO string
     * - Overwrite with incoming candles (incoming wins)
     * - Convert to sorted array and trim to MAX_HISTORY
     */
    function mergeCandles(existingArr, incomingCandles) {
        const map = new Map();

        for (const c of existingArr) {
            map.set(c.start, c);
        }

        for (const c of incomingCandles) {
            map.set(c.start, c);
        }

        const merged = Array.from(map.values());
        merged.sort((a, b) => new Date(a.start) - new Date(b.start));

        if (merged.length > MAX_HISTORY) {
            return merged.slice(-MAX_HISTORY);
        }
        return merged;
    }

    async function publish(symbolRaw, intervalRaw, klinesArray = []) {
        console.log("📦 publish() called for:", symbolRaw, intervalRaw);
        console.log("📊 Klines received:", klinesArray.length);

        try {
            const symbol = String(symbolRaw).toUpperCase();
            const instrument = toInstrument(symbol);
            const tf = intervalToSeconds(intervalRaw);

            if (!Array.isArray(klinesArray) || !klinesArray.length) return null;

            // Map raw klines -> standardized candle objects
            const candles = klinesArray.map(k => {
                const openTimeMs = Number(k.openTime) || Number(k.open_time) || Number(k.openTs) || 0;
                const start = new Date(openTimeMs).toISOString();
                return {
                    instrument,
                    timeframe: tf,
                    start,
                    open: Number(k.open),
                    high: Number(k.high),
                    low: Number(k.low),
                    close: Number(k.close),
                    volume: Number(k.volume || k.v || 0),
                    firstTickTime: new Date(openTimeMs).toISOString(),
                    lastTickTime: new Date(openTimeMs).toISOString(),
                };
            });

            // Merge into HISTORY efficiently
            const key = `${instrument}|${tf}`;
            const existing = HISTORY.has(key) ? HISTORY.get(key) : [];
            const merged = mergeCandles(existing, candles);
            HISTORY.set(key, merged);

            // Broadcast newest candles (we broadcast all incoming candles)
            for (const c of candles) {
                try {
                    broadcaster.broadcast({ type: 'candle_closed', candle: c });
                } catch (e) { /* ignore per-client errors */ }
            }

            // POST to Intelligence API in safe batches (if configured)
            if (intelUrl) {
                console.log("🚀 Sending to Intelligence (chunked):", intelUrl);

                // We'll send each batch as { data: [{ type:'ohlc', candle: {...} }, ...] }
                for (let i = 0; i < candles.length; i += BATCH_SIZE) {
                    const chunk = candles.slice(i, i + BATCH_SIZE);
                    const payload = {
                        data: chunk.map(c => ({
                            type: 'ohlc',
                            candle: {
                                instrument: c.instrument,
                                timeframe: c.timeframe,
                                start: c.start,
                                open: c.open,
                                high: c.high,
                                low: c.low,
                                close: c.close,
                                volume: c.volume
                            }
                        }))
                    };

                    try {
                        console.log(`📦 Sending batch ${Math.floor(i / BATCH_SIZE) + 1} | size=${payload.data.length}`);
                        const res = await axios.post(intelUrl, payload, {
                            headers: { 'Content-Type': 'application/json' },
                            timeout: 30000
                        });
                        console.log("🧠 Intelligence batch response:", res.status);
                    } catch (err) {
                        console.error("❌ Intelligence batch POST failed:", err.message || err);
                        if (err.response) {
                            console.error("   status:", err.response.status);
                            // Do not crash on a single batch failure; continue
                        }
                    }

                    // small throttle to avoid bursts
                    if (BATCH_DELAY_MS > 0) {
                        await new Promise(r => setTimeout(r, BATCH_DELAY_MS));
                    }
                }

                console.log("✅ All batches attempted to Intelligence");
            }

            return candles;
        } catch (err) {
            console.error('publish error', err?.message || err);
            return null;
        }
    }

    // convenience: read file content and publish
    async function publishFromFile(filePath) {
        if (!fs.existsSync(filePath)) {
            throw new Error('file-not-found:' + filePath);
        }
        const raw = fs.readFileSync(filePath, 'utf8');
        const arr = JSON.parse(raw);
        const fname = filePath.split(/[\\/]/).pop();
        const { symbol, interval } = parseSymbolFromFilename(fname);
        return publish(symbol, interval, arr);
    }

    return { publish, publishFromFile };
}
