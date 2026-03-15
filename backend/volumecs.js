// volumecs.js (ROOT FILE – run with: node volumecs.js)
// Standalone Express server exposing /volumecs API

import express from 'express';
import fetch from 'node-fetch';
import dotenv from 'dotenv';
import fs from 'fs/promises';
import path from 'path';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;
const BASE_URL = process.env.BINANCE_API_BASE || 'https://fapi.binance.com/fapi/v1';

// ---------------- SETTINGS ----------------
const settings = {
  quoteAsset: 'USDT',
  excludeKeyword: process.env.EXCLUDE_KEYWORD || '1000',
  maxSymbols: Number(process.env.MAX_SYMBOLS) || 600,
  timeframeEnv: process.env.TIMEFRAME || '8h', // analysis window
  candleOffsetEnv: Number(process.env.CANDLE) || 1, // CANDLE=1
  snapIntervalEnv: process.env.SNAP_INTERVAL || '1m', // SNAP_INTERVAL=1m
  idJsonPath: process.env.ID_JSON_PATH || path.resolve(process.cwd(), 'data', 'id.json'),
  BATCH_SIZE: Number(process.env.BATCH_SIZE) || 40,
};

// ---------------- HELPERS ----------------
function parseTimeframeToMs(tf) {
  const num = parseInt(tf, 10);
  if (tf.endsWith('m')) return num * 60 * 1000;
  if (tf.endsWith('h')) return num * 60 * 60 * 1000;
  if (tf.endsWith('d')) return num * 24 * 60 * 60 * 1000;
  throw new Error(`Invalid timeframe: ${tf}`);
}

function parseSnapIntervalToMs(interval) {
  const num = parseInt(interval, 10);
  if (interval.endsWith('m')) return num * 60 * 1000;
  if (interval.endsWith('h')) return num * 60 * 60 * 1000;
  if (interval.endsWith('d')) return num * 24 * 60 * 60 * 1000;
  return 60 * 1000;
}

function toIST(ts) {
  return new Date(ts).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
}

async function fetchJson(url) {
  const res = await fetch(url);
  const txt = await res.text();
  try { return JSON.parse(txt); } catch { return null; }
}

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

// ---------------- API ----------------
app.get('/volumecs', async (req, res) => {
  try {
    const timeframe = req.query.timeframe || settings.timeframeEnv; // 8h
    const candleOffset = Number(req.query.candleOffset) || settings.candleOffsetEnv; // 1
    const snapInterval = req.query.snapInterval || settings.snapIntervalEnv; // 1m

    const intervalMs = parseTimeframeToMs(timeframe);
    const snapMs = parseSnapIntervalToMs(snapInterval);

    const now = Date.now();
    const aligned = Math.floor(now / intervalMs) * intervalMs;
    const startTime = aligned - candleOffset * intervalMs;
    const endTime = startTime + intervalMs;

    // load circulating supply
    const idRaw = await fs.readFile(settings.idJsonPath, 'utf8');
    const idJson = JSON.parse(idRaw);

    // fetch tickers
    const tickers = await fetchJson(`${BASE_URL}/ticker/price`);
    const tickerSet = new Set(tickers.map(t => t.symbol));

    const symbols = Object.keys(idJson)
      .filter(s => s.endsWith(settings.quoteAsset))
      .filter(s => !s.includes(settings.excludeKeyword))
      .filter(s => tickerSet.has(s))
      .slice(0, settings.maxSymbols);

    const totalSnaps = Math.ceil(intervalMs / snapMs);

    // prepare timeline
    const timeline = {};
    for (let i = 0; i < totalSnaps; i++) {
      timeline[toIST(startTime + (i + 1) * snapMs)] = {};
    }

    const meta = {}; // symbol -> { circ, kmap, keys, lastPrice }

    const batches = chunk(symbols, settings.BATCH_SIZE);
    for (const batch of batches) {
      await Promise.all(batch.map(async symbol => {
        const circ = Number(idJson[symbol]?.circulating_supply);
        if (!circ) return;

        const snapUrl = `${BASE_URL}/klines?symbol=${symbol}&interval=${snapInterval}&startTime=${startTime}&endTime=${endTime}&limit=${totalSnaps + 5}`;
        const data = await fetchJson(snapUrl);

        const kmap = new Map();
        if (Array.isArray(data)) {
          data.forEach(k => {
            kmap.set(Number(k[0]), { price: Number(k[4]), vol: Number(k[5]) });
          });
        }

        const ticker = tickers.find(t => t.symbol === symbol);
        meta[symbol] = {
          circ,
          kmap,
          keys: Array.from(kmap.keys()).sort((a, b) => a - b),
          lastPrice: ticker ? Number(ticker.price) : null,
        };
      }));
    }

    // cumulative volume trackers
    const cumVol = new Map();
    const lastTs = new Map();
    symbols.forEach(s => { cumVol.set(s, 0); lastTs.set(s, null); });

    // build snapshots
    for (let i = 0; i < totalSnaps; i++) {
      const ts = startTime + (i + 1) * snapMs;
      const tsKey = toIST(ts);

      for (const symbol of symbols) {
        const m = meta[symbol];
        if (!m) continue;

        let entryTs = null;
        let entry = null;
        for (let j = m.keys.length - 1; j >= 0; j--) {
          if (m.keys[j] <= ts) {
            entryTs = m.keys[j];
            entry = m.kmap.get(entryTs);
            break;
          }
        }

        if (!entry) continue;

        const last = lastTs.get(symbol);
        let cv = cumVol.get(symbol);
        if (last === null || entryTs > last) {
          cv += entry.vol;
          cumVol.set(symbol, cv);
          lastTs.set(symbol, entryTs);
        }

        const volCs = cv / m.circ;
        timeline[tsKey][symbol] = [entry.price ?? m.lastPrice, cv, Number(volCs.toFixed(6))];
      }
    }

    res.json({
      meta: {
        timeframe,
        snapInterval,
        startTimeIST: toIST(startTime),
        endTimeIST: toIST(endTime),
        symbols: symbols.length,
      },
      timeline,
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// ---------------- START SERVER ----------------
app.listen(PORT, () => {
  console.log(`✅ volumecs API running on http://localhost:${PORT}/volumecs`);
});