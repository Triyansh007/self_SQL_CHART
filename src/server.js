import express from 'express';
import dotenv from 'dotenv';
import cors from 'cors';

import { intelligenceRoute } from './api/intelligenceRoute.js';
import PostgresLoader from './adapters/PostgresLoader.js';

dotenv.config();

const app = express();
const PORT = process.env.INTELLIGENCE_PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '500mb' }));

app.post('/api/intelligence', intelligenceRoute);

// NEW ROUTE
app.get('/history', async (req, res) => {

    const symbol = req.query.symbol || 'BTCUSDT';
    const limit = Number(req.query.limit) || 1000;

    try {

        const loader = new PostgresLoader();

        const candles = await loader.fetchBatch(symbol, 0);

        await loader.close();

        res.json(candles.map(d => d.candle));

    } catch (err) {

        console.error(err);
        res.status(500).json({ error: 'history load failed' });

    }

});

app.listen(PORT, () => {
    console.log(`🧠 Intelligence API running on :${PORT}`);
});