// src/engine/IntelligenceBridge.js
// Frontend bridge to fetch aggregated/historical candles from backend.
// Default calls relative `/history?symbol=EUR/USD&tf=60&limit=500`
// You can pass baseUrl to point at your backend.

export default class IntelligenceBridge {
    constructor({ baseUrl = '' } = {}) {
        // baseUrl example: 'http://localhost:3000' or '' for relative.
        this.baseUrl ='http://localhost:3001'
        //this.baseUrl = baseUrl.replace(/\/$/, '');
    }

    // instrument: 'EUR/USD' or 'BTCUSDT' depending on your backend contract.
    // tf in seconds (e.g. 60 for 1m)
    async fetchCandles({ instrument = 'EUR/USD', tf = 60, limit = 500 } = {}) {
        try {
            // adapt to your backend history endpoint shape
            const qSymbol = encodeURIComponent(instrument);
            const url = `${this.baseUrl}/history?symbol=${qSymbol}&tf=${tf}&limit=${limit}`;
            const res = await fetch(url);
            if (!res.ok) throw new Error(`history ${res.status}`);
            const data = await res.json();
            // Expect array of candles ascending
            return Array.isArray(data) ? data : (data.candles || []);
        } catch (err) {
            console.warn('IntelligenceBridge.fetchCandles failed', err.message);
            return [];
        }
    }
}
