// src/intelligence/TimeframeDetector.js

const TF_TABLE = [
    { maxDensity: 1, tf: 300 },
    { maxDensity: 5, tf: 60 },
    { maxDensity: 20, tf: 15 },
    { maxDensity: 50, tf: 5 },
    { maxDensity: Infinity, tf: 1 }
];

export default class TimeframeDetector {
    constructor() {
        this.tickCount = 0;
        this.startTime = Date.now();
    }

    recordTick() {
        this.tickCount++;
    }

    detect(qualityScore) {
        const now = Date.now();
        const elapsed = (now - this.startTime) / 1000;
        const density = elapsed > 0 ? this.tickCount / elapsed : 0;

        // reset window
        this.tickCount = 0;
        this.startTime = now;

        let suggestedTf = 60;

        for (const row of TF_TABLE) {
            if (density <= row.maxDensity) {
                suggestedTf = row.tf;
                break;
            }
        }

        // adjust based on candle quality
        if (qualityScore < 0.4) {
            suggestedTf = Math.max(suggestedTf, 60);
        }
        if (qualityScore > 0.8 && density > 20) {
            suggestedTf = Math.min(suggestedTf, 5);
        }

        return {
            tickDensity: Number(density.toFixed(2)),
            suggestedTf,
            reason: 'auto-detected'
        };
    }
}
