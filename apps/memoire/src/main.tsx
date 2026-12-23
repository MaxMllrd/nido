import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './page.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Safari sur iPhone ignore « user-scalable=no » : on refuse le geste de zoom lui-même.
for (const geste of ['gesturestart', 'gesturechange']) document.addEventListener(geste, (e) => e.preventDefault(), { passive: false })

// L'appli s'ouvre aussi sans réseau (voir vite.config.ts). La politique « memoire » n'autorise que cette adresse.
type Regle = { createScriptURL(u: string): string }
const types = (window as { trustedTypes?: { createPolicy(nom: string, r: Regle): Regle } }).trustedTypes
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const regle: Regle = { createScriptURL: () => '/sw.js' }
  const adresse = (types?.createPolicy('memoire', regle) ?? regle).createScriptURL('/sw.js')
  navigator.serviceWorker.register(adresse).catch((e) => console.warn('[memoire] ouverture hors ligne impossible', e))
}
