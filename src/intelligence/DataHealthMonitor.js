//src/intelligence/DataHealthMonitor.js
/**
 * DataHealthMonitor.js
 *
 * Analyze streams / candle sequences for gaps, duplicates, spikes, frozen feed, and produce a trust score.
 *
 * API:
 *   const monitor = new DataHealthMonitor({ expectedIntervalSec: 1 });
 *   const report = monitor.analyze(candlesArray);
 *
 * report:
 * {
 *   health: 'good' | 'degraded' | 'bad',
 *   trustScore: 0..1,
 *   issues: ['gap', 'duplicate', 'spike', 'stale'],
 *   metrics: { avgInterval, maxInterval, dupCount, spikeCount, volatility }
 * }
 */

export default class DataHealthMonitor {
    constructor(opts = {}) {
        this.expectedIntervalSec = opts.expectedIntervalSec || 1;
        this.gapThresholdFactor = opts.gapThresholdFactor || 4; // interval > expected * factor → gap
        this.spikeZ = opts.spikeZ || 5; // price change / stdev > spikeZ → spike
        this.staleSec = opts.staleSec || 10; // last data older than this → stale
    }

    _toSec(t) {
        if (typeof t === 'number') return Math.floor(t);
        const n = Date.parse(String(t));
        if (!Number.isFinite(n)) return null;
        return Math.floor(n / 1000);
    }

    analyze(candles = []) {
        if (!Array.isArray(candles) || candles.length === 0) {
            return { health: 'bad', trustScore: 0, issues: ['no_data'], metrics: {} };
        }

        // normalize times (seconds) and closes
        const times = [];
        const closes = [];
        for (const c of candles) {
            const ts = this._toSec(c.time ?? c.start ?? c.timestamp);
            if (ts == null) continue;
            times.push(ts);
            closes.push(Number(c.close ?? c.c ?? c.last ?? c.price ?? NaN));
        }
        if (times.length < 2) {
            return { health: 'degraded', trustScore: 0.3, issues: ['too_few_points'], metrics: { points: times.length } };
        }

        // metrics
        const diffs = [];
        for (let i = 1; i < times.length; i++) diffs.push(times[i] - times[i - 1]);

        const avgInterval = diffs.reduce((a, b) => a + b, 0) / diffs.length;
        const maxInterval = Math.max(...diffs);

        // duplicates
        const dupCount = diffs.filter(d => d === 0).length;

        // volatility (stddev of close returns)
        const returns = [];
        for (let i = 1; i < closes.length; i++) {
            const prev = closes[i - 1];
            const cur = closes[i];
            if (isFinite(prev) && isFinite(cur) && prev !== 0) returns.push((cur - prev) / Math.abs(prev));
        }
        const meanR = returns.reduce((a, b) => a + b, 0) / (returns.length || 1);
        const variance = returns.reduce((a, b) => a + Math.pow(b - meanR, 2), 0) / (returns.length || 1);
        const volatility = Math.sqrt(variance);

        // spikes detection: count returns with magnitude >> stdev
        const stdev = Math.sqrt(variance || 0.0000001);
        const spikeCount = returns.filter(r => Math.abs(r) > this.spikeZ * (stdev || 1e-8)).length;

        // staleness
        const lastTs = times[times.length - 1];
        const nowSec = Math.floor(Date.now() / 1000);
        const stale = (nowSec - lastTs) > this.staleSec;

        // issues
        const issues = [];
        if (maxInterval > this.gapThresholdFactor * this.expectedIntervalSec) issues.push('gap');
        if (dupCount > 0) issues.push('duplicate');
        if (spikeCount > 0) issues.push('spike');
        if (stale) issues.push('stale');

        // trust score: simple formula combining factors (0..1)
        let trustScore = 1;
        // penalize big gaps
        const gapPenalty = Math.min(1, (maxInterval / (this.expectedIntervalSec * this.gapThresholdFactor)) - 1);
        trustScore *= Math.max(0, 1 - gapPenalty * 0.8);

        // penalize spikes relative to number of points
        const spikePenalty = Math.min(0.6, spikeCount / Math.max(5, returns.length));
        trustScore *= Math.max(0, 1 - spikePenalty);

        // penalize duplicates
        const dupPenalty = Math.min(0.3, dupCount / Math.max(1, diffs.length));
        trustScore *= Math.max(0, 1 - dupPenalty);

        // stale severe hit
        if (stale) trustScore *= 0.4;

        // clamp
        trustScore = Math.max(0, Math.min(1, trustScore));

        // health label
        let health = 'good';
        if (trustScore < 0.35) health = 'bad';
        else if (trustScore < 0.8) health = 'degraded';

        return {
            health,
            trustScore: Number(trustScore.toFixed(3)),
            issues,
            metrics: {
                avgInterval: Number(avgInterval.toFixed(3)),
                maxInterval,
                dupCount,
                spikeCount,
                volatility: Number(volatility.toFixed(6)),
                points: times.length,
                lastTimestamp: lastTs,
            }
        };
    }
}
