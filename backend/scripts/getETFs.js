// scripts/getETFs.js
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
const OUT_FILE = path.join(OUT_DIR, 'etf_symbols.json');

async function run() {
    try {
        console.log('🔍 Fetching ETF symbols from TwelveData...');

        // ✅ Correct API for ETFs
        const res = await axios.get('https://api.twelvedata.com/etfs', {
            params: { apikey: API_KEY }
        });

        if (!res.data || !Array.isArray(res.data.data)) {
            throw new Error('Invalid response from TwelveData');
        }

        const etfs = res.data.data;

        // 👉 normalize ETF symbols
        const normalized = etfs.map((e, i) => ({
            id: i + 1,
            symbol: e.symbol,              // SPY, QQQ
            name: e.name || null,          // SPDR S&P 500 ETF Trust
            exchange: e.exchange || null,  // NYSE, NASDAQ
            country: e.country || null,
            currency: e.currency || null,
            type: 'etf'
        }));

        console.log('✅ ETFs fetched');
        console.log('📦 Total ETFs:', normalized.length);

        // ensure data folder exists
        if (!fs.existsSync(OUT_DIR)) {
            fs.mkdirSync(OUT_DIR, { recursive: true });
        }

        // overwrite every run (clean reinstall)
        fs.writeFileSync(
            OUT_FILE,
            JSON.stringify({
                source: 'twelvedata',
                type: 'etfs',
                updatedAt: new Date().toISOString(),
                count: normalized.length,
                symbols: normalized
            }, null, 2)
        );

        console.log('✅ ETF symbols stored');
        console.log('📄 File:', OUT_FILE);
    } catch (err) {
        console.error('❌ Failed:', err.message);
    }
}

run();
