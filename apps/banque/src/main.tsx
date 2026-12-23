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
