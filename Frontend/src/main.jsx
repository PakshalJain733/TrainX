import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import './styles/mobile-foundation.css'

// Auto-recover from stale chunk dynamic import failures on new production deployments
window.addEventListener('vite:preloadError', (event) => {
  console.warn('Vite chunk preload error detected, reloading page to fetch latest deployment...', event);
  window.location.reload();
});

window.addEventListener('error', (event) => {
  const msg = event?.message || '';
  if (
    msg.includes('dynamically imported module') ||
    msg.includes('Failed to load module script') ||
    msg.includes('Expected a JavaScript-or-Wasm module script')
  ) {
    const lastReload = sessionStorage.getItem('chunk_error_reload');
    const now = Date.now();
    if (!lastReload || now - parseInt(lastReload, 10) > 10000) {
      sessionStorage.setItem('chunk_error_reload', String(now));
      window.location.reload();
    }
  }
});

// Wipe any leftover PWA caches and non-push service workers from prior PWA installations
if (typeof window !== 'undefined') {
  if ('caches' in window) {
    caches.keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .catch(() => {});
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations()
      .then((regs) =>
        Promise.all(
          regs
            .filter((r) => {
              const url = r.active?.scriptURL || r.installing?.scriptURL || r.waiting?.scriptURL || '';
              return !url.endsWith('/sw.js');
            })
            .map((r) => r.unregister())
        )
      )
      .catch(() => {});
  }
}

const isInstalledPwa =
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.matchMedia?.('(display-mode: minimal-ui)')?.matches ||
    window.matchMedia?.('(display-mode: window-controls-overlay)')?.matches ||
    window.navigator?.standalone === true);

if (isInstalledPwa) {
  createRoot(document.getElementById('root')).render(
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        background: '#f8fafc',
        fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
      }}
    >
      <div
        style={{
          maxWidth: '440px',
          width: '100%',
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: '16px',
          padding: '28px',
          textAlign: 'center',
          boxShadow: '0 10px 25px rgba(15, 23, 42, 0.06)',
        }}
      >
        <h1 style={{ fontSize: '20px', fontWeight: 700, color: '#0f172a', margin: '0 0 10px' }}>
          Installed App Discontinued
        </h1>
        <p style={{ fontSize: '14px', lineHeight: 1.6, color: '#475569', margin: '0 0 20px' }}>
          The TrainX installed app (PWA) is no longer supported. Please uninstall this app and use TrainX directly in your web browser.
        </p>
        <a
          href={window.location.href}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            display: 'inline-block',
            padding: '10px 18px',
            borderRadius: '10px',
            background: '#4f46e5',
            color: '#ffffff',
            fontSize: '14px',
            fontWeight: 600,
            textDecoration: 'none',
          }}
        >
          Open in Browser
        </a>
      </div>
    </div>
  );
} else {
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
