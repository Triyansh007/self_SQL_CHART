// src/ui/Controls.js
import { CONFIG } from '../app/config.js';

export default function Controls(root, { onTimeframeChange, initial = CONFIG.DEFAULT_TF } = {}) {
    const container = document.createElement('div');
    container.style.position = 'absolute';
    container.style.left = '12px';
    container.style.top = '12px';
    container.style.zIndex = '30';
    container.style.display = 'flex';
    container.style.gap = '8px';
    container.style.alignItems = 'center';

    let activeBtn = null;

    function tfLabel(tf) {
        if (tf <= 1) return '1s';
        if (tf < 60) return `${tf}s`;
        if (tf === 60) return '1m';
        if (tf % 3600 === 0) return `${tf / 3600}h`;
        return `${tf / 60}m`;
    }

    CONFIG.TF_OPTIONS.forEach((tf) => {
        const btn = document.createElement('button');
        btn.textContent = tfLabel(tf);
        btn.style.padding = '6px 10px';
        btn.style.borderRadius = '8px';
        btn.style.border = 'none';
        btn.style.background = '#0f1720';
        btn.style.color = '#cbd5e1';
        btn.style.cursor = 'pointer';
        btn.style.opacity = (tf === initial) ? '1' : '0.6';

        btn.onclick = () => {
            // notify
            onTimeframeChange && onTimeframeChange(tf);
            // visual
            container.querySelectorAll('button').forEach(b => b.style.opacity = '0.6');
            btn.style.opacity = '1';
            activeBtn = btn;
        };

        container.appendChild(btn);
    });

    root.appendChild(container);
    return container;
}
