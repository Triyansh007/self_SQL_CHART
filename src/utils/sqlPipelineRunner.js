// src/utils/sqlPipelineRunner.js

import dotenv from "dotenv";
import PostgresLoader from "../adapters/PostgresLoader.js";

dotenv.config();

const INTELLIGENCE_URL =
  `http://localhost:${process.env.INTELLIGENCE_PORT || 3001}/api/intelligence`;

async function sendBatch(data) {
  const res = await fetch(INTELLIGENCE_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      data: data.map(d => d.candle)
    })
  });

  if (!res.ok) {
    throw new Error(`Intelligence API error: ${res.status}`);
  }

  return res.json();
}

async function run() {
  const loader = new PostgresLoader();

  const symbol = "BTCUSDT";
  let lastTime = 0;
  let total = 0;

  console.log("🚀 SQL → Intelligence pipeline started");

  try {
    while (true) {
      const batch = await loader.fetchBatch(symbol, lastTime);

      if (!batch || batch.length === 0) break;

      const result = await sendBatch(batch);

      lastTime = batch[batch.length - 1].candle.openTime;
      total += batch.length;

      console.log(`📊 processed ${total} candles`);
      console.log(`🧠 intelligence status: ${result.status}`);
    }
  } catch (err) {
    console.error("❌ pipeline error:", err.message);
  } finally {
    await loader.close();
  }

  console.log("✅ pipeline finished");
}

run();