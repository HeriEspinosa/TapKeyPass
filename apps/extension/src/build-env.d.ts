/**
 * Constantes de compilación de la extensión (las define Vite con `profileDefines`, ver
 * `build-profile.ts`). Solo se leen en `src/common/build-flags.ts`.
 * Autor: Ing. Heri Espinosa
 */

/** URL WebSocket del relay por defecto del perfil (local en desarrollo, pública en tienda). */
declare const __TKP_DEFAULT_RELAY_URL__: string;
/** `true` solo en desarrollo: permisos y scripts del sandbox local (`localhost`). */
declare const __TKP_LOCAL_SANDBOX__: boolean;
