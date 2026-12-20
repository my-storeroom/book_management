import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { App } from './App';
import { initInstallPrompt } from './pwa/install';
import { initDataGuards, useDataStore } from './state/dataStore';
import './styles/global.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
);

initDataGuards();
initInstallPrompt();
void useDataStore.getState().bootstrap();
