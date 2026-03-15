// scripts/getStock.js
import axios from 'axios';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config();

const API_KEY = process.env.TWELVEDATA_API_KEY;
if (!API_KEY) {
    console.error('❌ TWELVEDATA_API_KEY missing');
    process.exit(1);
}

const OUT_DIR = path.resolve('./data');
const OUT_FILE = path.join(OUT_DIR, 'stock_symbols.json');

async function run() {
    try {
        console.log('🔍 Fetching stock symbols from TwelveData...');

        // ✅ Correct API for stocks
        const res = await axios.get('https://api.twelvedata.com/stocks', {
            params: { apikey: API_KEY }
        });

        if (!res.data || !Array.isArray(res.data.data)) {
            throw new Error('Invalid response from TwelveData');
        }

        const stocks = res.data.data;

        // 👉 normalize stocks
        const normalized = stocks.map((s, i) => ({
            id: i + 1,
            symbol: s.symbol,              // AAPL, MSFT
            name: s.name || null,          // Apple Inc
            exchange: s.exchange || null,  // NASDAQ, NYSE
            country: s.country || null,
            currency: s.currency || null,
            type: 'stock'
        }));

        console.log('✅ Stocks fetched');
        console.log('📦 Total stocks:', normalized.length);

        // ensure data folder
        if (!fs.existsSync(OUT_DIR)) {
            fs.mkdirSync(OUT_DIR, { recursive: true });
        }

        // overwrite every run (clean reinstall)
        fs.writeFileSync(
            OUT_FILE,
            JSON.stringify({
                source: 'twelvedata',
                type: 'stocks',
                updatedAt: new Date().toISOString(),
                count: normalized.length,
                symbols: normalized
            }, null, 2)
        );

        console.log('✅ Stock symbols stored');
        console.log('📄 File:', OUT_FILE);
    } catch (err) {
        console.error('❌ Failed:', err.message);
    }
}

run();
