// src/index.js
import fs from 'fs';
import path from 'path';
import express from 'express';
import http from 'http';
import { WebSocketServer } from 'ws';
import dotenv from 'dotenv';
import cors from 'cors';
import { createStorePublisher } from './storePublisher.js';
import setupWsBroadcaster from './server/wsBroadcaster.js';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.DATA_OUTPUT_DIR || './data/output/BTCUSDT_1m.json';
const INTEL_URL = process.env.INTEL_URL || process.env.INTELLIGENCE_API || 'http://localhost:3001/api/intelligence';

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

app.use(cors());
app.use(express.json());

const HISTORY = new Map();

// create broadcaster first (required by publisher)
const broadcaster = setupWsBroadcaster(wss, {
  onSubscribe: (instr, tf) => {
    // no-op or log, your existing logic to subscribe adapter could live here
    console.log('WS subscribe request ->', instr, tf);
  },
  onUnsubscribe: (instr, tf) => {
    console.log('WS unsubscribe ->', instr, tf);
  }
});

// now create publisher with HISTORY + broadcaster + intel URL
const publisher = createStorePublisher({ HISTORY, broadcaster, intelUrl: INTEL_URL });

// simple endpoints for debugging & manual control
app.get('/store/list', (req, res) => {
  // return instrument keys we have in memory
  const keys = Array.from(HISTORY.keys());
  res.json({ count: keys.length, keys });
});

app.get('/store/last/:symbol/:interval', (req, res) => {
  const s = req.params.symbol;
  const interval = req.params.interval; // e.g. "1m"
  const instrument = s.replace('/', '_').toUpperCase();
  const tf = (() => {
    if (interval.endsWith('m')) return Number(interval.replace('m', '')) * 60;
    if (interval.endsWith('h')) return Number(interval.replace('h', '')) * 3600;
    return Number(interval) || 60;
  })();
  const key = `${instrument}|${tf}`;
  const arr = HISTORY.get(key) || [];
  res.json({ key, count: arr.length, last: arr.slice(-10) });
});

// manual publish by filename (path relative to DATA_DIR)
app.post('/store/publish-file', async (req, res) => {
  try {
    const { file } = req.body;
    if (!file) return res.status(400).json({ error: 'file required' });
    const p = (file.indexOf('/') === 0 || file.indexOf('\\') === 0) ? file : `${DATA_DIR}/${file}`;
    await publisher.publishFromFile(p);
    res.json({ ok: true, file: p });
  } catch (e) {
    res.status(500).json({ error: e?.message || String(e) });
  }
});

async function bootstrapInitialData() {
  const fullPath = path.resolve(DATA_DIR);

  console.log('DEBUG PATH:', fullPath);

  if (!fs.existsSync(fullPath)) {
    console.error('❌ FILE NOT FOUND:', fullPath);
    return;
  }

  console.log('FILE EXISTS. Publishing...');

  const result = await publisher.publishFromFile(fullPath);

  console.log('PUBLISH RESULT:', result ? result.length : 'NO DATA');

  console.log('✅ Initial bootstrap complete');
}

server.listen(PORT, async () => {
  console.log(`🚀 Backend running on port ${PORT}`);
  await bootstrapInitialData();
});
