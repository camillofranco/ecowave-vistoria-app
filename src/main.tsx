import { StrictMode } from 'react'
import { Capacitor } from '@capacitor/core'
import { createRoot } from 'react-dom/client'
import './index.css'
import TeamAccess from './components/TeamAccess'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TeamAccess />
  </StrictMode>,
)

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    if (Capacitor.isNativePlatform()) {
      // Native resources are served by the installed APK. Retire the previous web cache
      // while keeping the app origin and its IndexedDB visits.
      void navigator.serviceWorker.getRegistration().then(registration => registration?.unregister()).catch(() => {});
    } else {
      void navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  });
}
