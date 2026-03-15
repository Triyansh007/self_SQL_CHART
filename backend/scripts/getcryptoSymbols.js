// scripts/getCryptoSymbols.js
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
const OUT_FILE = path.join(OUT_DIR, 'crypto_symbols.json');

async function run() {
    try {
        console.log('🔍 Fetching crypto symbols from TwelveData...');

        // ✅ Correct API for crypto
        const res = await axios.get('https://api.twelvedata.com/cryptocurrencies', {
            params: { apikey: API_KEY }
        });

        if (!res.data || !Array.isArray(res.data.data)) {
            throw new Error('Invalid response from TwelveData');
        }

        const cryptos = res.data.data;

        // 👉 normalize crypto symbols
        const normalized = cryptos.map((c, i) => ({
            id: i + 1,
            symbol: c.symbol,                  // BTC/USD
            base: c.currency_base || null,     // BTC
            quote: c.currency_quote || null,   // USD
            exchange: 'CRYPTO',
            market: c.currency_group || null,  // Major / Minor
            type: 'crypto'
        }));

        console.log('✅ Crypto symbols fetched');
        console.log('📦 Total cryptos:', normalized.length);

        // ensure data folder
        if (!fs.existsSync(OUT_DIR)) {
            fs.mkdirSync(OUT_DIR, { recursive: true });
        }

        // overwrite every run (clean reinstall)
        fs.writeFileSync(
            OUT_FILE,
            JSON.stringify({
                source: 'twelvedata',
                type: 'crypto',
                updatedAt: new Date().toISOString(),
                count: normalized.length,
                symbols: normalized
            }, null, 2)
        );

        console.log('✅ Crypto symbols stored');
        console.log('📄 File:', OUT_FILE);
    } catch (err) {
        console.error('❌ Failed:', err.message);
    }
}

run();
