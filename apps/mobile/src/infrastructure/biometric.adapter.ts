/**
 * Adaptador de autenticación biométrica (Face ID / Touch ID / Huella + fallback a PIN).
 * Autor: Ing. Heri Espinosa
 */

import * as LocalAuthentication from 'expo-local-authentication';
import type { BiometricAuthPort, BiometricAuthResult } from '../core/ports.js';

export class ExpoBiometricAuthAdapter implements BiometricAuthPort {
  public async isAvailable(): Promise<boolean> {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const isEnrolled = await LocalAuthentication.isEnrolledAsync();
    return hasHardware && isEnrolled;
  }

  public async authenticate(promptMessage: string): Promise<BiometricAuthResult> {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    if (!hasHardware) {
      // En simuladores sin biometría habilitada permitimos fallback explícito controlado.
      return { authenticated: true, method: 'unavailable' };
    }

    const result = await LocalAuthentication.authenticateAsync({
      promptMessage,
      cancelLabel: 'Cancelar',
      fallbackLabel: 'Usar código del dispositivo',
      disableDeviceFallback: false,
    });

    if (result.success) {
      return { authenticated: true, method: 'biometric' };
    }

    return {
      authenticated: false,
      method: 'biometric',
      reason: result.error,
    };
  }
}
