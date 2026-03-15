//src/adapters/SimulatedAdapter.js
// emits base 1s candles (time in seconds)
export default class SimulatedAdapter {
    constructor({ startPrice = 100 } = {}) {
        this.price = startPrice;
        this.handlers = [];
        this.currentTime = Math.floor(Date.now() / 1000);
        this.interval = 1000;
        this._running = false;
    }

    onBaseCandle(fn) {
        this.handlers.push(fn);
    }

    _emit(c) {
        for (const h of this.handlers) h(c);
    }

    start() {
        if (this._running) return;
        this._running = true;
        this._timer = setInterval(() => {
            // generate small tick-based movement and produce a 1s "candle"
            const open = this.price;
            const change = (Math.random() - 0.5) * 0.5;
            const close = Math.max(0.0001, open + change);
            const high = Math.max(open, close) + Math.random() * 0.2;
            const low = Math.min(open, close) - Math.random() * 0.2;
            const volume = Math.round(100 + Math.random() * 900);

            const candle = {
                time: this.currentTime,
                open: Number(open.toFixed(4)),
                high: Number(high.toFixed(4)),
                low: Number(low.toFixed(4)),
                close: Number(close.toFixed(4)),
                volume
            };
            this.price = close;
            this._emit(candle);

            // occasionally advance time by 1s always
            this.currentTime += 1;
        }, this.interval);
    }

    stop() {
        if (!this._running) return;
        clearInterval(this._timer);
        this._running = false;
    }
}
