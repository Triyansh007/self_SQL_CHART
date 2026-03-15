//src/engine/CandleDrawer.js

export default class CandleDrawer {
    constructor(ctx, styles = {}) {
        this.ctx = ctx;
        this.styles = Object.assign({
            up: '#26a69a',
            down: '#ef5350'
        }, styles);
    }

    draw(x, candleWidth, candle, scaler) {
        const ctx = this.ctx;
        const color = candle.close >= candle.open ? this.styles.up : this.styles.down;
        const half = Math.max(1, Math.floor(candleWidth / 2));

        const yOpen = scaler.priceToY(candle.open);
        const yClose = scaler.priceToY(candle.close);
        const yHigh = scaler.priceToY(candle.high);
        const yLow = scaler.priceToY(candle.low);

        // wick
        ctx.beginPath();
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(1, Math.floor(candleWidth / 6));
        ctx.moveTo(x + candleWidth / 2, yHigh);
        ctx.lineTo(x + candleWidth / 2, yLow);
        ctx.stroke();

        // body
        ctx.fillStyle = color;
        const top = Math.min(yOpen, yClose);
        const height = Math.max(1, Math.abs(yClose - yOpen));
        ctx.fillRect(x, top, candleWidth, height);
    }
}
