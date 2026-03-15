// src/engine/Renderer.js
import Scaler from './Scaler.js';
import CandleDrawer from './CandleDrawer.js';

export default class Renderer {
    constructor(canvas, styles = {}) {
        this.canvas = canvas;
        this.ctx = canvas.ctx;
        this.styles = styles;
        this.scaler = new Scaler(canvas.width, canvas.height);
        this.drawer = new CandleDrawer(this.ctx, {
            up: styles.CANDLE_UP,
            down: styles.CANDLE_DOWN
        });
    }

    resize() {
        this.scaler.updateSize(this.canvas.width, this.canvas.height);
    }

    drawGrid() {
        const ctx = this.ctx;
        ctx.strokeStyle = this.styles.GRID;
        ctx.lineWidth = 1;
        const rows = 4;

        for (let i = 0; i <= rows; i++) {
            const y = (this.canvas.height / rows) * i;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(this.canvas.width, y);
            ctx.stroke();
        }
    }

    drawPriceLabel(y, price) {
        const ctx = this.ctx;
        const text = price.toFixed(4);

        ctx.font = '12px monospace';
        const padding = 6;
        const w = ctx.measureText(text).width + padding * 2;
        const h = 18;

        const x = this.canvas.width - w - 2;

        ctx.fillStyle = '#0f172a';
        ctx.fillRect(x, y - h / 2, w, h);

        ctx.strokeStyle = '#334155';
        ctx.strokeRect(x, y - h / 2, w, h);

        ctx.fillStyle = '#e5e7eb';
        ctx.fillText(text, x + padding, y + 4);
    }

    drawTimeLabel(x, time) {
        const ctx = this.ctx;
        const date = new Date(time * 1000);
        const text = date.toLocaleTimeString();

        ctx.font = '12px monospace';
        const padding = 6;
        const w = ctx.measureText(text).width + padding * 2;
        const h = 18;

        const y = this.canvas.height - h - 2;

        ctx.fillStyle = '#0f172a';
        ctx.fillRect(x - w / 2, y, w, h);

        ctx.strokeStyle = '#334155';
        ctx.strokeRect(x - w / 2, y, w, h);

        ctx.fillStyle = '#e5e7eb';
        ctx.fillText(text, x - w / 2 + padding, y + 13);
    }

    render(candles, candleWidth, spacing, offsetIndex, mouseState) {
        const ctx = this.ctx;
        this.canvas.clear(this.styles.BG);
        this.resize();
        this.drawGrid();

        if (!candles || candles.length === 0) return;

        this.scaler.computeRange(candles);

        const visibleCount = candles.length;

        for (let i = 0; i < visibleCount; i++) {
            const c = candles[i];
            const x = this.scaler.indexToX(i, visibleCount, candleWidth, spacing);
            this.drawer.draw(x, candleWidth, c, this.scaler);
        }

        // ===============================
        // 🔥 CROSSHAIR + PRICE + TIME
        // ===============================
        if (mouseState && mouseState.active) {
            const { x, y } = mouseState;

            // crosshair lines
            ctx.strokeStyle = 'rgba(255,255,255,0.15)';
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, this.canvas.height);
            ctx.moveTo(0, y);
            ctx.lineTo(this.canvas.width, y);
            ctx.stroke();

            // price from Y
            const price =
                this.scaler.max -
                ((y - this.scaler.padding.top) / this.scaler.innerHeight) *
                (this.scaler.max - this.scaler.min);

            this.drawPriceLabel(y, price);

            // candle index from X
            const totalWidth = visibleCount * (candleWidth + spacing);
            const startX = Math.max(
                this.scaler.padding.left,
                this.canvas.width - this.scaler.padding.right - totalWidth
            );

            const relX = x - startX;
            const idx = Math.floor(relX / (candleWidth + spacing));

            if (idx >= 0 && idx < visibleCount) {
                const c = candles[idx];

                // vertical highlight
                ctx.fillStyle = 'rgba(255,255,255,0.04)';
                const cx = this.scaler.indexToX(idx, visibleCount, candleWidth, spacing);
                ctx.fillRect(cx - spacing / 2, 0, candleWidth + spacing, this.canvas.height);

                // time label
                this.drawTimeLabel(x, c.time);
            }
        }
    }
}
