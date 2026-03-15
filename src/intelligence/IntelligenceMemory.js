//src/intelligence/IntelligenceMemory.js
/**
 * IntelligenceMemory.js
 *
 * Simple in-memory memory store for learning which TF/indicators worked in which context.
 * - learn(contextFingerprint, meta)  // store results
 * - querySimilar(contextMetrics, n=3) // returns nearest learned examples
 *
 * This is lightweight and serializable (if you later want to persist to file/db).
 */

function _euclid(a = {}, b = {}, keys = []) {
    let s = 0;
    for (const k of keys) {
        const av = Number(a[k] ?? 0);
        const bv = Number(b[k] ?? 0);
        s += Math.pow(av - bv, 2);
    }
    return Math.sqrt(s);
}

export default class IntelligenceMemory {
    constructor(opts = {}) {
        this.store = []; // array of { id, fingerprint, metrics, meta, ts }
        this.maxEntries = opts.maxEntries || 5000;
        this.metricKeys = opts.metricKeys || ['volatility', 'bodyRatio', 'wickRatio', 'volumeScore'];
    }

    /**
     * Save a learning example
     *  - fingerprint: string or generated key (optional)
     *  - metrics: { volatility, bodyRatio, wickRatio, volumeScore, ... }
     *  - meta: { bestTf, indicators: [...], notes }
     */
    learn(fingerprint = null, metrics = {}, meta = {}) {
        const id = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const entry = { id, fingerprint, metrics, meta, ts: Date.now() };
        this.store.push(entry);
        if (this.store.length > this.maxEntries) this.store.shift();
        return id;
    }

    /**
     * Query similar learned items by Euclidean distance on metricKeys.
     * Returns array sorted by distance ascending, with score (0..1) where 1 = exact match.
     */
    querySimilar(metrics = {}, n = 5) {
        if (!this.store.length) return [];
        const results = this.store.map(entry => {
            const dist = _euclid(metrics, entry.metrics, this.metricKeys);
            return { entry, dist };
        });
        results.sort((a, b) => a.dist - b.dist);
        const maxDist = results[results.length - 1]?.dist || 1;
        return results.slice(0, n).map(r => ({
            id: r.entry.id,
            fingerprint: r.entry.fingerprint,
            metrics: r.entry.metrics,
            meta: r.entry.meta,
            ts: r.entry.ts,
            similarity: Number((1 - Math.min(1, r.dist / (maxDist || 1))).toFixed(3))
        }));
    }

    /**
     * Get aggregated suggestion from memory for a given metrics object.
     * This gives a simple voting-weighted suggestion for timeframe and indicators.
     */
    suggestFromMemory(metrics = {}) {
        const neighbors = this.querySimilar(metrics, 10);
        if (!neighbors.length) return null;

        // weight suggestions by similarity
        const weightMap = {};
        for (const n of neighbors) {
            const w = n.similarity;
            const meta = n.meta || {};
            if (meta.bestTf) {
                weightMap[meta.bestTf] = (weightMap[meta.bestTf] || 0) + w;
            }
        }
        // pick best tf
        const bestTf = Object.keys(weightMap).sort((a, b) => weightMap[b] - weightMap[a])[0];

        // indicators aggregate
        const indicatorVotes = {};
        for (const n of neighbors) {
            const indicators = n.meta?.indicators || [];
            for (const ind of indicators) {
                const key = (ind.type || ind).toString();
                indicatorVotes[key] = (indicatorVotes[key] || 0) + n.similarity;
            }
        }
        const indicators = Object.entries(indicatorVotes)
            .sort((a, b) => b[1] - a[1])
            .map(([k]) => k);

        return {
            fromNeighbors: neighbors.length,
            suggestedTf: bestTf ? (isNaN(Number(bestTf)) ? bestTf : Number(bestTf)) : null,
            suggestedIndicators: indicators.slice(0, 5)
        };
    }

    // utility: export & import memory (for persistence)
    export() {
        return JSON.stringify({ store: this.store });
    }
    import(jsonStr) {
        try {
            const parsed = JSON.parse(jsonStr);
            if (parsed?.store && Array.isArray(parsed.store)) {
                this.store = parsed.store.slice(-this.maxEntries);
                return true;
            }
        } catch { /* ignore */ }
        return false;
    }
}
