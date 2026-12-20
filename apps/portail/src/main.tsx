import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { Hub } from './hub/Hub';
import { isDesktop } from './platform';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Le logiciel installé ouvre directement dIAy ; le site passe par « Mes ateliers ». */}
    {isDesktop ? <App /> : <Hub />}
  </StrictMode>,
);

// Version navigateur : reste utilisable sans réseau. Inutile dans le logiciel installé.
if ('serviceWorker' in navigator && import.meta.env.PROD && !isDesktop) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
