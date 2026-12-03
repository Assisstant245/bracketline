import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import App from './App';
import { AuthProvider, useAuth } from './lib/auth';
import { ToastProvider } from './lib/toast';
import { NotificationsProvider } from './lib/notifications';

const SPLASH_MIN_MS = 2900;   // measured from when the splash first painted: long enough for the whole logo animation

/** Fades the splash screen (plain HTML in index.html) out once the app and the login check are ready. */
function SplashController() {
  const { ready } = useAuth();
  useEffect(() => {
    const boot = document.getElementById('boot');
    if (!boot) return undefined;
    if (!ready) return undefined;
    const quick = document.documentElement.classList.contains('no-splash');
    const shown = performance.now() - (window.__bootStart ?? 0);   // how long the splash has been on screen
    const wait = quick ? 0 : Math.max(0, SPLASH_MIN_MS - shown);
    const t = setTimeout(() => {
      boot.classList.add('boot-hide');
      try { sessionStorage.setItem('bl_splash', '1'); } catch { /* storage blocked */ }
      setTimeout(() => boot.remove(), 650);
    }, wait);
    return () => clearTimeout(t);
  }, [ready]);
  return null;
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <NotificationsProvider>
            <SplashController />
            <App />
          </NotificationsProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
);
