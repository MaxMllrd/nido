import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { Hub } from './hub/Hub';
import { isAppliMere, isDesktop } from './platform';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Le logiciel dIAy ouvre directement dIAy ; le site et l'appli mère passent par « Mes ateliers ». */}
    {isDesktop && !isAppliMere ? <App /> : <Hub />}
  </StrictMode>,
);

// Version navigateur et appli mère : reste utilisable sans réseau. Inutile dans le logiciel dIAy.
if ('serviceWorker' in navigator && import.meta.env.PROD && (!isDesktop || isAppliMere)) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
