// id.js
// MASTER PIPELINE — SNAPSHOT MODE
// Every run produces a FRESH id.json (no merge, no history)

import fs from "fs-extra";
import path from "path";
import dotenv from "dotenv";
import { fetchBinanceSymbols } from "./src/binance/fetchSymbols.js";

dotenv.config();

// ---- paths ----
const DATA_DIR = path.resolve("./data");
const OUT_MAP = path.join(DATA_DIR, "id.json");
const OUT_UNMATCH = path.join(DATA_DIR, "id_unmatched.json");

const OVERRIDES_FILE = path.resolve(process.cwd(), "overrides.json");

// ---- CMC ----
const CMC_API_KEY = process.env.CMC_API_KEY;
const CMC_BASE = "https://pro-api.coinmarketcap.com/v1/cryptocurrency/listings/latest";

if (!CMC_API_KEY) {
  console.error("❌ CMC_API_KEY missing in .env");
  process.exit(1);
}

const UNIVERSE_TOP = Number(process.env.UNIVERSE_TOP || 1000);
const PER_PAGE = Number(process.env.PER_PAGE || 250);
const PAGE_DELAY_MS = Number(process.env.PAGE_DELAY_MS || 1000);
const PAGES = Math.ceil(UNIVERSE_TOP / PER_PAGE);

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const U = (s) => String(s || "").trim().toUpperCase();
const L = (s) => String(s || "").trim().toLowerCase();

// ---- fetch CMC snapshot ----
async function fetchCMCMarkets(convert = "USD") {
  const all = [];

  for (let page = 1; page <= PAGES; page++) {
    const start = (page - 1) * PER_PAGE + 1;
    const url = `${CMC_BASE}?start=${start}&limit=${PER_PAGE}&convert=${convert}&sort=market_cap`;

    console.log(`📡 CMC page ${page}/${PAGES}`);

    const res = await fetch(url, {
      headers: { "X-CMC_PRO_API_KEY": CMC_API_KEY }
    });

    if (!res.ok) break;

    const json = await res.json();
    if (!Array.isArray(json?.data)) break;

    for (const c of json.data) {
      all.push({
        id: c.id,
        symbol: U(c.symbol),
        name: c.name,
        slug: c.slug,
        cmc_rank: c.cmc_rank,
        circulating_supply: c.circulating_supply,
        market_cap: c.quote?.[convert]?.market_cap,
        price: c.quote?.[convert]?.price,
      });
    }

    if (page < PAGES) await sleep(PAGE_DELAY_MS);
  }

  console.log(`📥 CMC snapshot size: ${all.length}`);
  return all;
}

// ---- build index ----
function indexCMC(markets) {
  const m = new Map();
  for (const c of markets) {
    if (!m.has(c.symbol)) m.set(c.symbol, []);
    m.get(c.symbol).push(c);
  }
  return m;
}

function chooseBest(list = []) {
  if (list.length === 0) return null;
  if (list.length === 1) return list[0];
  return list.slice().sort((a, b) => (a.cmc_rank ?? 999999) - (b.cmc_rank ?? 999999))[0];
}

// ---- resolve snapshot ----
function resolve(symbols, markets, overrides = {}) {
  const idx = indexCMC(markets);
  const map = {};
  const unmatched = [];

  for (const s of symbols) {
    const pair = s.symbol;
    const base = U(s.base);

    if (overrides[pair]) {
      map[pair] = {
        symbol: pair,
        base,
        cmc_id: overrides[pair],
        resolved_via: "override",
        price: s.price ?? s.current_price ?? null,
      };
      continue;
    }

    const best = chooseBest(idx.get(base) || []);
    if (!best) {
      unmatched.push({ pair, base });
      continue;
    }

    map[pair] = {
      symbol: pair,
      base,
      cmc_id: best.id,
      cmc_rank: best.cmc_rank,
      circulating_supply: best.circulating_supply,
      market_cap: best.market_cap,
      price: best.price,
      resolved_via: "cmc",
    };
  }

  return { map, unmatched };
}

// ---- MAIN ----
async function main() {
  await fs.ensureDir(DATA_DIR);

  let overrides = {};
  if (await fs.pathExists(OVERRIDES_FILE)) {
    overrides = await fs.readJson(OVERRIDES_FILE);
  }

  console.log("🔁 Step 1 — Binance snapshot");
  process.env.TYPE = "futures";
  const symbols = await fetchBinanceSymbols();

  console.log("🔁 Step 2 — CMC snapshot");
  const markets = await fetchCMCMarkets();

  console.log("🔁 Step 3 — Resolve snapshot");
  const { map, unmatched } = resolve(symbols, markets, overrides);

  // 🔥 HARD OVERWRITE (snapshot)
  await fs.writeJson(OUT_MAP, map, { spaces: 2 });
  await fs.writeJson(OUT_UNMATCH, unmatched, { spaces: 2 });

  console.log(`\n✅ SNAPSHOT COMPLETE`);
  console.log(`📊 Binance symbols: ${symbols.length}`);
  console.log(`🔗 Resolved: ${Object.keys(map).length}`);
  console.log(`❓ Unmatched: ${unmatched.length}`);
}

main();
