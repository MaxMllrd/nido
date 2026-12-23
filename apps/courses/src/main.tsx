import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Pas de zoom à deux doigts : Safari sur iPhone ignore « user-scalable=no », il faut refuser le geste lui-même.
for (const geste of ['gesturestart', 'gesturechange']) document.addEventListener(geste, (e) => e.preventDefault(), { passive: false })
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 && e.cancelable) e.preventDefault() }, { passive: false })
