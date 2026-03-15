// src/binance/fetchSymbols.js
import axios from "axios";
import fs from "fs-extra";

const SYMBOLS_FILE = "./data/symbols.json";
const TICKER_FILE = "./data/tricker.json"; // <-- NEW

export async function fetchBinanceSymbols() {
  const typeRaw = (process.env.TYPE || "spot").toLowerCase();
  const type = typeRaw === "futures" ? "futures" : "spot";

  console.log(`🚀 Fetching Binance ${type.toUpperCase()} USDT PERPETUAL symbols (SNAPSHOT MODE)...`);

  const exchangeInfoUrl =
    type === "futures"
      ? "https://fapi.binance.com/fapi/v1/exchangeInfo"
      : "https://api.binance.com/api/v3/exchangeInfo";

  const pricesUrl =
    type === "futures"
      ? "https://fapi.binance.com/fapi/v1/ticker/price"
      : "https://api.binance.com/api/v3/ticker/price";

  // ⚡ parallel fetch
  const [exchangeRes, pricesRes] = await Promise.all([
    axios.get(exchangeInfoUrl, { timeout: 20000 }),
    axios.get(pricesUrl, { timeout: 20000 }),
  ]);

  const symbols = exchangeRes.data.symbols || [];
  const prices = pricesRes.data || [];

  // ---- price map ----
  const priceMap = new Map();
  for (const p of prices) {
    const price = Number(p.price);
    if (Number.isFinite(price) && price > 0) {
      priceMap.set(p.symbol, price);
    }
  }

  const finalSymbols = [];
  const tickerMeta = {}; // <-- NEW MAP

  for (const s of symbols) {
    if (
      s.quoteAsset !== "USDT" ||
      s.status !== "TRADING" ||
      s.contractType !== "PERPETUAL" ||
      !priceMap.has(s.symbol)
    ) {
      continue;
    }

    // ---- extract filters ----
    let tickSize = null;
    let stepSize = null;
    let minNotional = null;

    for (const f of s.filters || []) {
      if (f.filterType === "PRICE_FILTER") {
        tickSize = Number(f.tickSize);
      } else if (f.filterType === "LOT_SIZE") {
        stepSize = Number(f.stepSize);
      } else if (f.filterType === "MIN_NOTIONAL") {
        minNotional = Number(f.notional);
      }
    }

    // safety
    if (!tickSize || !stepSize || !minNotional) continue;

    // ---- symbols snapshot (existing) ----
    finalSymbols.push({
      symbol: s.symbol,        // BTCUSDT
      base: s.baseAsset,       // BTC
      market: "futures",
      price: priceMap.get(s.symbol),
    });

    // ---- ticker snapshot (NEW) ----
    tickerMeta[s.symbol] = {
      tickSize,
      stepSize,
      minNotional,
    };
  }

  // ---- HARD OVERWRITE ----
  await fs.ensureDir("./data");
  await fs.writeJson(SYMBOLS_FILE, finalSymbols, { spaces: 2 });
  await fs.writeJson(TICKER_FILE, tickerMeta, { spaces: 2 });

  console.log(`✅ Snapshot saved`);
  console.log(`📊 FUTURES USDT PERPETUAL symbols: ${finalSymbols.length}`);
  console.log(`📄 symbols.json overwritten`);
  console.log(`📄 tricker.json created (${Object.keys(tickerMeta).length})`);

  return finalSymbols;
}
