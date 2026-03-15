//scripts/getSymbols.js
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
const OUT_FILE = path.join(OUT_DIR, 'forex_symbols.json');

async function run() {
    try {
        console.log('🔍 Fetching forex pairs from TwelveData...');

        // Fetching forex pairs from the correct API endpoint
        const res = await axios.get('https://api.twelvedata.com/forex_pairs', {
            params: { apikey: API_KEY }
        });

        // If the response doesn't contain expected data, throw an error
        if (!res.data || !Array.isArray(res.data.data)) {
            throw new Error('Invalid response from TwelveData or unexpected format');
        }

        // 👉 Filter and normalize forex pairs
        const forex = res.data.data;

        // Normalize and assign ID to each forex pair
        const normalized = forex.map((s, i) => ({
            id: i + 1, // Assigning ID starting from 1
            symbol: s.symbol,         // Example: EUR/USD
            base: s.currency_base || null,
            quote: s.currency_quote || null,
            exchange: 'TwelveData',   // Default exchange value as 'TwelveData'
            country: null             // Optionally you can add country data here if available
        }));

        console.log('✅ Forex pairs fetched from TwelveData');
        console.log('📦 Total forex pairs:', normalized.length);

        // 👉 Ensure the output directory exists
        if (!fs.existsSync(OUT_DIR)) {
            fs.mkdirSync(OUT_DIR, { recursive: true });
        }

        // 👉 Save the normalized forex data to a JSON file
        fs.writeFileSync(
            OUT_FILE,
            JSON.stringify({
                source: 'twelvedata',
                type: 'forex',
                updatedAt: new Date().toISOString(),
                count: normalized.length,
                symbols: normalized
            }, null, 2)
        );

        console.log('✅ Forex symbols stored');
        console.log('📄 File:', OUT_FILE);
    } catch (err) {
        console.error('❌ Failed:', err.message);
    }
}

run();
