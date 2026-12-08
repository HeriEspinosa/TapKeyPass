/**
 * Inicialización temprana del generador CSPRNG nativo con `expo-crypto` para Hermes.
 * Autor: Ing. Heri Espinosa
 *
 * Conecta el generador criptográfico del sistema operativo móvil (iOS SecRandomCopyBytes /
 * Android SecureRandom) directamente con `@tapkeypass/shared-crypto`.
 */

import { registerSecureRandomProvider } from '@tapkeypass/shared-crypto';
import * as ExpoCrypto from 'expo-crypto';

let initialized = false;

export function ensureMobileCryptoBootstrap(): void {
  if (initialized) {
    return;
  }
  registerSecureRandomProvider((length: number) => ExpoCrypto.getRandomBytes(length));
  initialized = true;
}
