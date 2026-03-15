//src/server.js
import './styles/base.css';
import App from './app/App.js';

document.addEventListener('DOMContentLoaded', () => {
    const root = document.getElementById('app');
    App(root);
});
