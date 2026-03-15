//src/adapters/PostgresLoader.js

import pkg from "pg";
import dotenv from "dotenv";

dotenv.config();

const { Pool } = pkg;

export default class PostgresLoader {

    constructor() {
        this.pool = new Pool({
            host: process.env.DB_HOST,
            port: process.env.DB_PORT,
            user: process.env.DB_USER,
            password: process.env.DB_PASS,
            database: process.env.DB_NAME
        });

        this.batchSize = 100000;
    }

    async fetchBatch(symbol, lastTime = 0) {

        const query = `
            SELECT time, open, high, low, close, volume
            FROM klines
            WHERE symbol = $1
            AND time > $2
            ORDER BY time ASC
            LIMIT ${this.batchSize}
        `;

        const { rows } = await this.pool.query(query, [symbol, lastTime]);

        if (!rows.length) return [];

        return rows.map(r => ({
            type: "ohlc",
            candle: {
                openTime: Number(r.time),
                open: Number(r.open),
                high: Number(r.high),
                low: Number(r.low),
                close: Number(r.close),
                volume: Number(r.volume)
            }
        }));
    }

    async close() {
        await this.pool.end();
    }
}
