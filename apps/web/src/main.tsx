import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { AuthProvider } from '@sora/client';
import { bootstrap } from './config';
import { App } from './App';
import './index.css';

bootstrap();

// A tab opened before a deploy asks for page files that no longer exist: reload once to get the new version.
window.addEventListener('vite:preloadError', (event) => {
  const key = 'sora-reloaded-at';
  if (Date.now() - Number(sessionStorage.getItem(key) ?? 0) < 60_000) return;
  sessionStorage.setItem(key, String(Date.now()));
  event.preventDefault();
  window.location.reload();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
