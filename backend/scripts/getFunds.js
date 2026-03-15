// scripts/getFunds.js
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
const OUT_FILE = path.join(OUT_DIR, 'funds_symbols.json');

async function run() {
    try {
        console.log('🔍 Fetching fund symbols from TwelveData...');

        const res = await axios.get('https://api.twelvedata.com/funds', {
            params: { apikey: API_KEY }
        });

        // ✅ correct validation
        if (
            !res.data ||
            res.data.status !== 'ok' ||
            !res.data.result ||
            !Array.isArray(res.data.result.list)
        ) {
            throw new Error('Invalid response structure from TwelveData');
        }

        const funds = res.data.result.list;

        console.log('✅ Funds fetched from API');
        console.log('📦 Total funds:', funds.length);

        // 👉 normalize
        const normalized = funds.map((f, i) => ({
            id: i + 1,
            symbol: f.symbol,
            name: f.name || null,
            exchange: f.exchange || null,
            mic: f.mic_code || null,
            country: f.country || null,
            currency: f.currency || null,
            type: f.type || 'FUND',
            isin: f.isin || null,
            cusip: f.cusip || null,
            figi: f.figi_code || null
        }));

        // ensure data dir
        if (!fs.existsSync(OUT_DIR)) {
            fs.mkdirSync(OUT_DIR, { recursive: true });
        }

        // overwrite every run
        fs.writeFileSync(
            OUT_FILE,
            JSON.stringify(
                {
                    source: 'twelvedata',
                    type: 'funds',
                    updatedAt: new Date().toISOString(),
                    count: normalized.length,
                    symbols: normalized
                },
                null,
                2
            )
        );

        console.log('✅ Funds stored successfully');
        console.log('📄 File:', OUT_FILE);

    } catch (err) {
        console.error('❌ Failed:', err.message);
    }
}

run();
