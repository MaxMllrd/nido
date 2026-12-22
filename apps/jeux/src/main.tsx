import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './styles.css'

const Demo = import.meta.env.DEV && new URLSearchParams(location.search).has('demo')
  ? lazy(() => import('./ecrans/Demo').then((m) => ({ default: m.Demo }))) : null

createRoot(document.getElementById('root')!).render(
  <StrictMode>{Demo ? <Suspense><Demo /></Suspense> : <App />}</StrictMode>,
)
