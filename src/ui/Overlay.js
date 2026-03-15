// src/ui/Overlay.js
export default class Overlay {
    constructor(parent) {
        this.priceBox = document.createElement('div');
        this.timeBox = document.createElement('div');

        [this.priceBox, this.timeBox].forEach(el => {
            el.style.position = 'absolute';
            el.style.background = '#0f172a';
            el.style.color = '#e5e7eb';
            el.style.padding = '4px 8px';
            el.style.borderRadius = '6px';
            el.style.fontSize = '12px';
            el.style.pointerEvents = 'none';
            el.style.display = 'none';
            el.style.zIndex = '50';
            parent.appendChild(el);
        });
    }

    update({ time, price }) {
        if (!time || typeof price === 'undefined') {
            this.priceBox.style.display = 'none';
            this.timeBox.style.display = 'none';
            return;
        }

        const date = new Date(time * 1000);

        this.priceBox.style.display = 'block';
        this.timeBox.style.display = 'block';

        this.priceBox.textContent = Number(price).toFixed(4);
        this.timeBox.textContent =
            date.toLocaleDateString() + ' ' + date.toLocaleTimeString();

        // right price box
        this.priceBox.style.right = '8px';
        this.priceBox.style.top = '50%';
        this.priceBox.style.transform = 'translateY(-50%)';

        // bottom time box
        this.timeBox.style.left = '50%';
        this.timeBox.style.bottom = '6px';
        this.timeBox.style.transform = 'translateX(-50%)';
    }
}
