//src/intelligence/IntelligenceController.js
export default class IntelligenceController {
    constructor(engine) {
        this.engine = engine;
        this.lastTf = null;
    }

    onIntelligencePacket(packet) {
        const { baseCandle, suggestedTf } = packet;

        // 1️⃣ Always feed base candle
        this.engine.onBaseCandle(baseCandle);

        // 2️⃣ Auto-switch timeframe ONLY when needed
        if (suggestedTf && suggestedTf !== this.lastTf) {
            this.engine.setTimeframe(suggestedTf);
            this.lastTf = suggestedTf;
        }
    }
}
