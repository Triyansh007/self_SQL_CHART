// src/server/wsBroadcaster.js

/**
 * WebSocket Broadcaster
 * ---------------------
 * - Manages WS clients
 * - Handles subscribe / unsubscribe
 * - Broadcasts candles only to relevant subscribers
 */

export default function setupWsBroadcaster(wss, hooks = {}) {
    const {
        onSubscribe = () => { },
        onUnsubscribe = () => { }
    } = hooks;

    // Map<ws, Set<"INSTRUMENT|TF">>
    const clientSubs = new Map();

    wss.on('connection', (ws) => {
        console.log('🔌 WS client connected');

        clientSubs.set(ws, new Set());

        ws.on('message', (msg) => {
            try {
                const data = JSON.parse(msg.toString());

                // expected format:
                // { action: 'subscribe', instrument: 'BTCUSDT', timeframe: 60 }
                // { action: 'unsubscribe', instrument: 'BTCUSDT', timeframe: 60 }

                const { action, instrument, timeframe } = data;
                if (!action || !instrument || !timeframe) return;

                const key = `${instrument}|${timeframe}`;

                if (action === 'subscribe') {
                    clientSubs.get(ws).add(key);
                    onSubscribe(instrument, timeframe);

                    ws.send(JSON.stringify({
                        type: 'subscribed',
                        instrument,
                        timeframe
                    }));
                }

                if (action === 'unsubscribe') {
                    clientSubs.get(ws).delete(key);
                    onUnsubscribe(instrument, timeframe);

                    ws.send(JSON.stringify({
                        type: 'unsubscribed',
                        instrument,
                        timeframe
                    }));
                }

            } catch (err) {
                console.error('❌ WS message parse error', err.message);
            }
        });

        ws.on('close', () => {
            console.log('❌ WS client disconnected');
            clientSubs.delete(ws);
        });

        ws.on('error', () => {
            clientSubs.delete(ws);
        });
    });

    /**
     * Broadcast candle to relevant subscribers only
     */
    function broadcast(payload) {
        if (!payload?.candle) return;

        const { instrument, timeframe } = payload.candle;
        const key = `${instrument}|${timeframe}`;

        for (const [ws, subs] of clientSubs.entries()) {
            if (ws.readyState !== ws.OPEN) continue;
            if (!subs.has(key)) continue;

            ws.send(JSON.stringify(payload));
        }
    }

    /**
     * Broadcast to ALL clients (rarely needed)
     */
    function broadcastAll(payload) {
        for (const ws of clientSubs.keys()) {
            if (ws.readyState !== ws.OPEN) continue;
            ws.send(JSON.stringify(payload));
        }
    }

    return {
        broadcast,
        broadcastAll
    };
}
