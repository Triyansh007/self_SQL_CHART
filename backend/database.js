/**
 * database.js — One-man-army klines fetcher + live updater
 *
 * Usage:
 *  1) npm i axios ws dotenv fast-csv
 *  2) put your id.json at ./data/id.json (array or object values; each entry must contain `symbol` and `cmc_rank`)
 *  3) create .env (optional values shown below)
 *  4) node database.js
 *
 * .env options (defaults shown):
 *  MONTH_LIMIT=2
 *  TOP_RANK=5
 *  INTERVAL=1m
 *  REST_DELAY_MS=500
 *  WS_UPDATE_THROTTLE_MS=500
 *  API_STORE_URL=                 # if set, POSTs { symbol, interval, klines: [...] } to this URL
 *  OUTPUT_DIR=./data/output       # where to write JSON/CSV when API_STORE_URL is not set
 *
 * Notes:
 *  - Uses Binance public REST: https://api.binance.com/api/v3/klines
 *  - Pages with limit=1000, advances by lastOpen + interval
 *  - Retries on REST/network errors with exponential backoff
 *  - Maintains in-memory dedup store keyed by symbol|interval -> Map(openTime -> candle)
 *  - When writing locally it overwrites per-symbol files with deduped sorted candles
 */

import dotenv from 'dotenv';
dotenv.config();

import fs from 'fs';
import path from 'path';
import axios from 'axios';
import WebSocket from 'ws';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ----------------- CONFIG -----------------
const BINANCE_KLINE_URL = 'https://api.binance.com/api/v3/klines';
const MONTH_LIMIT = parseInt(process.env.MONTH_LIMIT || '2', 10);
const TOP_RANK = parseInt(process.env.TOP_RANK || '5', 10);
const INTERVAL = process.env.INTERVAL || '1m'; // e.g. 1m,5m,1h,1d
const REST_DELAY_MS = parseInt(process.env.REST_DELAY_MS || '500', 10);
const WS_UPDATE_THROTTLE_MS = parseInt(process.env.WS_UPDATE_THROTTLE_MS || '500', 10);
const API_STORE_URL = process.env.API_STORE_URL || ''; // if empty => save locally
const OUTPUT_DIR = process.env.OUTPUT_DIR || path.join(__dirname, 'data', 'output');
const ID_JSON_PATH = path.join(__dirname, 'data', 'id.json');

// ----------------- SAFETY CHECKS -----------------
if (!fs.existsSync(ID_JSON_PATH)) {
    console.error(`id.json missing at ${ID_JSON_PATH}. Place your id.json there and try again.`);
    process.exit(1);
}
if (!fs.existsSync(path.dirname(OUTPUT_DIR))) {
    fs.mkdirSync(path.dirname(OUTPUT_DIR), { recursive: true });
}
if (!fs.existsSync(OUTPUT_DIR)) fs.mkdirSync(OUTPUT_DIR, { recursive: true });

// ----------------- UTILS -----------------
function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function parseIntervalToMs(interval) {
    // supports formats like 1m,5m,1h,4h,1d
    const m = /^(\d+)(m|h|d)$/.exec(interval);
    if (!m) throw new Error('Unsupported interval format: ' + interval);
    const n = parseInt(m[1], 10);
    const unit = m[2];
    switch (unit) {
        case 'm': return n * 60 * 1000;
        case 'h': return n * 60 * 60 * 1000;
        case 'd': return n * 24 * 60 * 60 * 1000;
        default: throw new Error('Unsupported interval unit: ' + unit);
    }
}

function binanceKlineToSimple(k) {
    const openTime = k[0];

    return {
        openTime,
        timestampIST: formatIST(openTime), // ✅ ADDED
        open: Number(k[1]),
        high: Number(k[2]),
        low: Number(k[3]),
        close: Number(k[4]),
        volume: Number(k[5]),
        closeTime: k[6] || null
    };
}

function formatISO(ts) {
    return new Date(ts).toISOString();
}
function formatIST(ts) {
    return new Date(ts + (5.5 * 60 * 60 * 1000)).toISOString();
}

// ----------------- IN-MEM STORE -----------------
// STORE: Map("SYM|interval" => Map(openTime => simplifiedCandle))
const STORE = new Map();

function getStoreKey(symbol, interval) {
    return `${symbol}|${interval}`;
}

function ensureBucket(symbol, interval) {
    const key = getStoreKey(symbol, interval);
    if (!STORE.has(key)) STORE.set(key, new Map());
    return STORE.get(key);
}

function upsertKlinesToStore(symbol, interval, klinesArray) {
    // klinesArray are simplified objects {openTime,open,...}
    const bucket = ensureBucket(symbol, interval);
    for (const k of klinesArray) bucket.set(k.openTime, k);
}

// write full symbol store to JSON + CSV (sorted ascending by openTime)
// write full symbol store to JSON (sorted ascending by openTime)
function writeSymbolStoreFiles(symbol, interval) {
    const bucket = ensureBucket(symbol, interval);
    const all = Array.from(bucket.values()).sort((a, b) => a.openTime - b.openTime);

    // nothing to write
    if (!all.length) return;

    const filename = `${symbol}_${interval}.json`;
    const jsonPath = path.join(OUTPUT_DIR, filename);

    try {
        fs.writeFileSync(jsonPath, JSON.stringify(all, null, 2), 'utf8');
        // optional brief log (comment out if too noisy)
        // console.log(`Saved ${filename} (${all.length} candles)`);
    } catch (err) {
        console.error(`Failed to write ${jsonPath}:`, err?.message || err);
    }
}

// ----------------- ID JSON and selection -----------------
let idJsonRaw;
try {
    idJsonRaw = JSON.parse(fs.readFileSync(ID_JSON_PATH, 'utf8'));
} catch (err) {
    console.error('Failed to parse id.json:', err.message || err);
    process.exit(1);
}
const idEntries = Array.isArray(idJsonRaw) ? idJsonRaw : Object.values(idJsonRaw || {});
const candidates = idEntries.filter(e => e && e.symbol).map(e => {
    const rank = (typeof e.cmc_rank === 'number') ? e.cmc_rank : (e.cmc_rank ? Number(e.cmc_rank) : Infinity);
    return { symbol: e.symbol, rank };
});
candidates.sort((a, b) => a.rank - b.rank);
const selected = candidates.slice(0, TOP_RANK).map(x => x.symbol);

if (selected.length === 0) {
    console.error('No symbols selected. Make sure id.json entries have "symbol" (and optionally "cmc_rank").');
    process.exit(1);
}
console.log('Selected symbols:', selected);

// ----------------- REST: paged fetch with retries -----------------
const msPerInterval = parseIntervalToMs(INTERVAL);
const now = Date.now();
const millisPerMonth = 30 * 24 * 60 * 60 * 1000;
const startTimeGlobal = now - (MONTH_LIMIT * millisPerMonth);

// helper: fetch a page starting at "startTime" (limit 1000)
// returns array of raw klines (arrays)
async function fetchKlinesPage(symbol, interval, startTime, limit = 1000) {
    const params = { symbol, interval, startTime, limit };
    const maxRetries = 5;
    let attempt = 0;
    let backoff = 500;

    while (attempt < maxRetries) {
        attempt++;
        try {
            const resp = await axios.get(BINANCE_KLINE_URL, { params, timeout: 20000 });
            if (!Array.isArray(resp.data)) {
                throw new Error('Unexpected response data');
            }
            return resp.data;
        } catch (err) {
            const status = err?.response?.status;
            console.warn(`REST fetch attempt ${attempt}/${maxRetries} failed for ${symbol} (status=${status || 'N/A'}). Retrying in ${backoff}ms...`);
            await sleep(backoff);
            backoff *= 2;
        }
    }
    throw new Error(`Failed to fetch klines after ${maxRetries} attempts for ${symbol}`);
}

async function fetchFullHistoryForSymbol(symbol) {
    console.log(`\n⚡ Fast fetch for ${symbol}`);

    const intervalMs = msPerInterval;
    const start = startTimeGlobal;
    const end = now;

    // 1️⃣ calculate all startTimes (1000 candles per request)
    const startTimes = [];
    let t = start;

    while (t < end) {
        startTimes.push(t);
        t += intervalMs * 1000;
    }

    console.log(`🧮 ${symbol} needs ${startTimes.length} REST calls`);

    const CONCURRENCY = 20; // SAFE (<1200/min)
    let totalFetched = 0;

    // 2️⃣ batch parallel fetch
    for (let i = 0; i < startTimes.length; i += CONCURRENCY) {
        const batch = startTimes.slice(i, i + CONCURRENCY);

        const promises = batch.map(st =>
            fetchKlinesPage(symbol, INTERVAL, st, 1000)
                .then(page => page.map(binanceKlineToSimple))
                .catch(() => [])
        );

        const results = await Promise.all(promises);

        // 3️⃣ merge results
        for (const candles of results) {
            if (candles.length) {
                upsertKlinesToStore(symbol, INTERVAL, candles);
                totalFetched += candles.length;
            }
        }
    }

    // 4️⃣ write once at the end
    writeSymbolStoreFiles(symbol, INTERVAL);

    console.log(`✅ ${symbol} fetched ${totalFetched} candles`);
}

// ----------------- outgoing: POST or local save -----------------
async function handleOutgoingBatch(symbol, interval, simplifiedArray) {
    // simplifiedArray is array of simplified klines
    if (API_STORE_URL) {
        // post to remote
        try {
            await axios.post(API_STORE_URL, { symbol, interval, klines: simplifiedArray }, { timeout: 20000 });
            console.log(`Posted ${simplifiedArray.length} klines for ${symbol} to ${API_STORE_URL}`);
        } catch (err) {
            console.error(`Failed to POST klines for ${symbol}:`, err?.response?.status, err?.message || err);
            // still write locally as fallback
            writeSymbolStoreFiles(symbol, interval);
        }
    } else {
        // local mode: we update store already; just write files (overwrites)
        writeSymbolStoreFiles(symbol, interval);
    }
}

// ----------------- WebSocket (combined) -----------------
function buildCombinedWsUrl(symbols, interval) {
    // stream format: <symbollower>@kline_<interval>
    const streams = symbols.map(s => `${s.toLowerCase()}@kline_${interval}`).join('/');
    return `wss://stream.binance.com:9443/stream?streams=${streams}`;
}

let wsConnection = null;
let wsReconnectTimer = null;

function startWebsocket(symbols) {
    if (!symbols || symbols.length === 0) return;
    const wsUrl = buildCombinedWsUrl(symbols, INTERVAL);
    console.log('\nConnecting WebSocket to:', wsUrl);

    wsConnection = new WebSocket(wsUrl);

    const lastSentForSymbol = {}; // symbol -> timestamp ms

    wsConnection.on('open', () => {
        console.log('WebSocket connected');
    });

    wsConnection.on('message', async (raw) => {
        try {
            const parsed = JSON.parse(raw.toString());
            const payload = parsed.data || parsed;
            if (!payload || payload.e !== 'kline') return;

            const k = payload.k;
            const symbol = payload.s;
            const openTime = k.t;

            const isFinal = !!k.x;

            const simple = {
                openTime,
                timestampIST: formatIST(openTime),
                open: Number(k.o),
                high: Number(k.h),
                low: Number(k.l),
                close: Number(k.c),
                volume: Number(k.v),
                isFinal,

                // 🔥 CORE FIX
                closeTime: isFinal
                    ? (k.T || k.C || null)   // ✅ final candle → exchange truth
                    : Date.now()             // ✅ running candle → generated
            };

            // upsert into store (live)
            upsertKlinesToStore(symbol, INTERVAL, [simple]);

            // throttle outgoing posts/saves per symbol
            const nowTs = Date.now();
            if (!lastSentForSymbol[symbol] || (nowTs - lastSentForSymbol[symbol] >= WS_UPDATE_THROTTLE_MS)) {
                lastSentForSymbol[symbol] = nowTs;
                try {
                    if (API_STORE_URL) {
                        await axios.post(API_STORE_URL, { symbol, interval: INTERVAL, klines: [simple] }, { timeout: 15000 });
                        console.log(`WS update posted for ${symbol} (final=${simple.isFinal}) @ ${formatISO(simple.openTime)}`);
                    } else {
                        // write local files (overwrite) for that symbol
                        writeSymbolStoreFiles(symbol, INTERVAL);
                        console.log(`WS update saved locally for ${symbol} (final=${simple.isFinal}) @ ${formatISO(simple.openTime)}`);
                    }
                } catch (err) {
                    console.error('Failed to POST WS update:', err?.message || err);
                }
            }
        } catch (err) {
            console.error('WS message parse error:', err?.message || err);
        }
    });

    wsConnection.on('close', (code, reason) => {
        console.warn(`WebSocket closed (code=${code}, reason=${reason}). Reconnect in 3s...`);
        wsConnection = null;
        wsReconnectTimer = setTimeout(() => startWebsocket(symbols), 3000);
    });

    wsConnection.on('error', (err) => {
        console.error('WebSocket error:', err?.message || err);
        // connection will usually close and trigger reconnect
    });
}

// ----------------- MAIN -----------------
async function main() {
    console.log('Starting database sync with settings:');
    console.log({ MONTH_LIMIT, TOP_RANK, INTERVAL, API_STORE_URL: API_STORE_URL || '(local-mode)', OUTPUT_DIR });

    // sequential fetch (safe). If TOP_RANK is small you can parallelize later.
    for (const sym of selected) {
        try {
            await fetchFullHistoryForSymbol(sym);
        } catch (err) {
            console.error(`Error during history fetch for ${sym}:`, err?.message || err);
        }
    }

    // start websocket
    startWebsocket(selected);

    console.log('Initial historical fetch complete. WebSocket running for live updates.');
}

// graceful shutdown
function shutdown() {
    console.log('Shutting down gracefully...');
    try {
        if (wsConnection) wsConnection.close(1000, 'client-shutdown');
        if (wsReconnectTimer) clearTimeout(wsReconnectTimer);
        // write any stores to disk
        for (const sym of selected) writeSymbolStoreFiles(sym, INTERVAL);
    } catch (err) {
        console.error('Error during shutdown:', err);
    } finally {
        process.exit(0);
    }
}

process.on('SIGINT', () => {
    console.log('SIGINT received');
    shutdown();
});
process.on('SIGTERM', () => {
    console.log('SIGTERM received');
    shutdown();
});

main().catch(err => {
    console.error('Fatal error in main:', err?.message || err);
    process.exit(1);
});
