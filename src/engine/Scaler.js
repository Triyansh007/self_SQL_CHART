//src/engine/Scaler.js

export default class Scaler {
    constructor(width, height, padding = { top: 16, bottom: 28, left: 12, right: 80 }) {
        this.updateSize(width, height, padding);
    }

    updateSize(width, height, padding = this.padding) {
        this.width = width;
        this.height = height;
        this.padding = padding;
        this.innerWidth = Math.max(10, this.width - (this.padding.left + this.padding.right));
        this.innerHeight = Math.max(10, this.height - (this.padding.top + this.padding.bottom));
    }

    computeRange(candles, paddingFactor = 0.02) {
        if (!candles || !candles.length) {
            this.min = 0;
            this.max = 1;
            return;
        }
        let min = Infinity, max = -Infinity;
        for (const c of candles) {
            if (c.low < min) min = c.low;
            if (c.high > max) max = c.high;
        }
        if (min === max) { min -= 1; max += 1; }
        const range = max - min;
        this.min = min - range * paddingFactor;
        this.max = max + range * paddingFactor;
    }

    priceToY(price) {
        const ratio = (price - this.min) / (this.max - this.min);
        return this.padding.top + (1 - ratio) * this.innerHeight;
    }

    indexToX(i, count, candleWidth, spacing, offsetCandles = 0) {
        // right aligned: last candle at right side (before right padding)
        const total = count * (candleWidth + spacing);
        const startX = Math.max(this.padding.left, this.width - this.padding.right - total);
        return startX + i * (candleWidth + spacing);
    }
}
