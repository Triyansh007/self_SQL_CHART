//src/app/App.js

import ChartCanvas from '../canvas/ChartCanvas.js';
import Engine from '../engine/Engine.js';
import SmartAdapter from '../adapters/SmartAdapter.js';
import IntelligenceBridge from '../engine/IntelligenceBridge.js';
import Controls from '../ui/Controls.js';
import Overlay from '../ui/Overlay.js';
import { CONFIG } from './config.js';

export default function App(root) {

    // ===== Root Styling =====
    root.style.width = '100vw';
    root.style.height = '100vh';
    root.style.position = 'relative';
    root.style.overflow = 'hidden';
    document.body.style.margin = '0';

    // ===== Canvas Wrapper =====
    const canvasWrapper = document.createElement('div');
    canvasWrapper.style.width = '100%';
    canvasWrapper.style.height = '100%';
    canvasWrapper.style.position = 'relative';
    root.appendChild(canvasWrapper);

    // ===== Canvas + Overlay =====
    const chartCanvas = new ChartCanvas(canvasWrapper);
    const overlay = new Overlay(canvasWrapper);

    // ===== Intelligence Bridge (HTTP history endpoint) =====
    const bridge = new IntelligenceBridge({
        baseUrl: 'http://localhost:3001'
    });

    // ===== Engine =====
    const engine = new Engine(chartCanvas, {
        overlay,
        bridge,
        instrument: 'BTCUSDT'
    });

    engine.setTimeframe(CONFIG.DEFAULT_TF);
    engine.start();

    // ===== Controls UI =====
    const controls = new Controls(root, {
        onTimeframeChange: (tf) => {
            engine.setTimeframe(tf);

            // Optional: re-subscribe WS when TF changes
          /*  if (ws && ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({
                    type: 'subscribe',
                    instrument: 'BTC_USDT',
                    tf: tf
                }));
            }*/
        }
    });

    // ===== Smart Adapter =====
    const smart = new SmartAdapter(engine);

    // ===== WebSocket (Realtime Feed) =====
    //const ws = new WebSocket('ws://localhost:3001'); // change if needed

  /*  ws.addEventListener('open', () => {
        console.log('WS Connected');

        ws.send(JSON.stringify({
            type: 'subscribe',
            instrument: 'BTC_USDT',
            tf: CONFIG.DEFAULT_TF
        }));
    });

    ws.addEventListener('message', (ev) => {
        try {
            const msg = JSON.parse(ev.data);

            if (msg?.type === 'candle_closed' || msg?.type === 'candle_update') {

                if (!msg.candle) return;

                smart.push({
                    ...msg.candle,
                    instrument: msg.candle.instrument || 'BTCUSDT'
                });
            }

            if (msg?.type === 'intelligence_signal') {
                overlay.showSignal(msg.signal);
            }

        } catch (err) {
            console.error('WS Parse Error:', err);
        }
    });

    ws.addEventListener('close', () => {
        console.warn('WS Disconnected');
    });

    ws.addEventListener('error', (err) => {
        console.error('WS Error:', err);
    });*/

    // ===== Debug Exposure =====
    window._engine = engine;
    window._adapter = smart;
   // window._ws = ws;

    return root;
}
