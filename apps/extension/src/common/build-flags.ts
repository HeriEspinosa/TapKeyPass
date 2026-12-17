/**
 * Valores del perfil de compilación (desarrollo o tienda) para el resto del código.
 * Autor: Ing. Heri Espinosa
 *
 * Único punto que lee las constantes de `define`: el resto de la extensión importa estos
 * valores con nombre y tipo, y las pruebas reciben siempre el perfil de desarrollo.
 */

/** Relay con el que arranca la extensión hasta que el usuario elija otro. */
export const DEFAULT_RELAY_URL: string = __TKP_DEFAULT_RELAY_URL__;

/** Sandbox local (`localhost`) habilitado: solo en el perfil de desarrollo. */
export const LOCAL_SANDBOX_ENABLED: boolean = __TKP_LOCAL_SANDBOX__;
