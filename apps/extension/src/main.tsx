/**
 * Punto de montaje React del Popup de la extensión TapKeyPass.
 * Autor: Ing. Heri Espinosa
 */

import './common/zod-jitless.js';
import React from 'react';
import { createRoot } from 'react-dom/client';
// Tipografías de la marca empaquetadas con la extensión (sin peticiones a terceros; CSP MV3
// solo permite fuentes del propio origen). Solo el subconjunto latino, que cubre español e inglés.
import '@fontsource/ibm-plex-mono/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/ibm-plex-sans/latin-700.css';
import '@fontsource/space-grotesk/latin-700.css';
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
