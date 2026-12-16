/**
 * Script del mundo de la PÁGINA (MAIN) para las llaves de acceso (Fase 5b).
 * Autor: Ing. Heri Espinosa
 *
 * Se registra con `world: 'MAIN'` y `runAt: 'document_start'` solo en los sitios donde el
 * usuario activó TapKeyPass y la opción «Llaves de acceso con el teléfono», para envolver
 * `navigator.credentials` antes de que la página lo use. Toda la lógica vive en
 * `core/passkey-interceptor.ts`; aquí solo se instala sobre la ventana real.
 */

import { installPasskeyInterceptor } from '../core/passkey-interceptor.js';

installPasskeyInterceptor(window);
