import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './styles.css';
import { registerSW } from 'virtual:pwa-register';

// 有新版時自動換成新版：打開、切回這個分頁、或每 30 分鐘檢查一次
const updateSW = registerSW({
  immediate: true,
  onRegisteredSW(url, reg) {
    if (!reg) return;
    const check = () => { if (navigator.onLine) reg.update().catch(() => {}); };
    setInterval(check, 30 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  },
  onNeedRefresh() { updateSW(true); }
});

ReactDOM.createRoot(document.getElementById('root')).render(<App />);
