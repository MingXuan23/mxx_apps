import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { applyTheme, getThemePreference } from './core/storage/preferences';
import { App } from './App';
import './index.css';

applyTheme(getThemePreference());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
