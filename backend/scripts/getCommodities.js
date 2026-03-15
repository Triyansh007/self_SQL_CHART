// scripts/getCommodities.js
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
const OUT_FILE = path.join(OUT_DIR, 'commodities_symbols.json');

async function run() {
    try {
        console.log('🔍 Fetching commodities from TwelveData...');

        // ✅ Commodities API
        const res = await axios.get('https://api.twelvedata.com/commodities', {
            params: { apikey: API_KEY }
        });

        if (!res.data || !Array.isArray(res.data.data)) {
            throw new Error('Invalid response from TwelveData');
        }

        const commodities = res.data.data;

        // 👉 normalize commodities
        const normalized = commodities.map((c, i) => ({
            id: i + 1,
            symbol: c.symbol,               // XAU/USD, BRENT, NGAS
            name: c.name || null,           // Gold, Crude Oil
            exchange: c.exchange || 'GLOBAL',
            country: c.country || null,
            currency: c.currency || null,
            category: c.category || null,   // energy, metals, agriculture
            type: 'commodity'
        }));

        console.log('✅ Commodities fetched');
        console.log('📦 Total commodities:', normalized.length);

        // ensure data folder exists
        if (!fs.existsSync(OUT_DIR)) {
            fs.mkdirSync(OUT_DIR, { recursive: true });
        }

        // overwrite every run (clean install)
        fs.writeFileSync(
            OUT_FILE,
            JSON.stringify(
                {
                    source: 'twelvedata',
                    type: 'commodities',
                    updatedAt: new Date().toISOString(),
                    count: normalized.length,
                    symbols: normalized
                },
                null,
                2
            )
        );

        console.log('✅ Commodities stored');
        console.log('📄 File:', OUT_FILE);
    } catch (err) {
        console.error('❌ Failed:', err.message);
    }
}

run();
