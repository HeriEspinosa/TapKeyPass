/**
 * Punto de montaje React del Popup de la extensión TapKeyPass.
 * Autor: Ing. Heri Espinosa
 */

import React from 'react';
import { createRoot } from 'react-dom/client';
import './common/i18n.js';
import './common/theme.css';
import { ExtensionPopup } from './components/organisms/ExtensionPopup.js';

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <ExtensionPopup />
    </React.StrictMode>,
  );
}
