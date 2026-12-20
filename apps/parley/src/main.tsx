import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)

// Parley n'est plus une appli à installer à part : on installe « Mes ateliers ».
// On retire l'ancien service worker de /anglais/ s'il avait été enregistré.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => {
    if (new URL(r.scope).pathname.startsWith('/anglais/')) r.unregister()
  })).catch(() => {})
  if ('caches' in window) caches.delete('parley-v1').catch(() => {})
}
