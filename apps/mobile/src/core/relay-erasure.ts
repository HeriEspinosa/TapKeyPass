/**
 * Borrar los datos de este teléfono en el relay (derecho de supresión).
 * Autor: Ing. Heri Espinosa
 *
 * Google Play y la App Store exigen que quien crea una cuenta pueda borrarla desde la app. En
 * TapKeyPass la «cuenta» es el registro anónimo del teléfono en cada relay que usa: claves
 * PÚBLICAS, sobres cifrados pendientes, el respaldo en línea y la pertenencia a una organización.
 * La bóveda NO se toca: vive en el teléfono y sigue disponible.
 *
 * Orden (cada paso necesita lo que el siguiente borra):
 * 1. Borrar el respaldo en línea. Si falla (sin red), se detiene todo y no se ha cambiado nada.
 * 2. Avisar y olvidar los navegadores de confianza (dejan de pedirle credenciales).
 * 3. Desvincular los demás teléfonos (reciben el aviso por el buzón).
 * 4. Pedir a cada relay que borre este teléfono: sale de su organización y se eliminan su
 *    registro, su cuenta anónima, sus sobres y sus tokens.
 * 5. Solo si TODOS los relays confirmaron, olvidar el estado local ligado al relay (organización,
 *    testigo de auditoría y token push). Si alguno falló, se informa y se puede reintentar.
 */

export interface RelayErasurePort {
  /** Orígenes HTTP de los relays donde este teléfono pudo registrarse. */
  readonly origins: () => readonly string[];
  readonly disableOnlineBackup: () => Promise<void>;
  readonly revokeBrowsers: () => Promise<void>;
  readonly unlinkPhones: () => Promise<void>;
  readonly eraseDevice: (origin: string) => Promise<void>;
  readonly forgetLocalRelayState: () => Promise<void>;
}

export interface RelayErasureResult {
  readonly erased: readonly string[];
  readonly failed: readonly string[];
}

export async function eraseRelayData(port: RelayErasurePort): Promise<RelayErasureResult> {
  // Se calculan antes de revocar: revocar borra los registros de donde salen los orígenes.
  const origins = Array.from(new Set(port.origins()));
  await port.disableOnlineBackup();
  await port.revokeBrowsers();
  await port.unlinkPhones();

  const erased: string[] = [];
  const failed: string[] = [];
  for (const origin of origins) {
    try {
      await port.eraseDevice(origin);
      erased.push(origin);
    } catch {
      failed.push(origin);
    }
  }
  if (failed.length === 0) {
    await port.forgetLocalRelayState();
  }
  return { erased, failed };
}
