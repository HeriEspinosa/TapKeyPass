/**
 * Adaptador de autenticación local (Face ID / Touch ID / Huella + PIN del sistema).
 * Autor: Ing. Heri Espinosa
 *
 * La decisión de qué pedir la toma el núcleo puro `evaluateLocalAuthentication`:
 * un teléfono sin ningún bloqueo de pantalla NUNCA se considera autenticado.
 */

import * as LocalAuthentication from 'expo-local-authentication';
import i18n from '../common/i18n.js';
import {
  evaluateLocalAuthentication,
  type DeviceSecurityLevel,
  type LocalAuthenticationMode,
} from '../core/auth-policy.js';
import type { BiometricAuthPort, BiometricAuthResult } from '../core/ports.js';

function toSecurityLevel(level: LocalAuthentication.SecurityLevel): DeviceSecurityLevel {
  switch (level) {
    case LocalAuthentication.SecurityLevel.BIOMETRIC_STRONG:
      return 'biometric_strong';
    case LocalAuthentication.SecurityLevel.BIOMETRIC_WEAK:
      return 'biometric_weak';
    case LocalAuthentication.SecurityLevel.SECRET:
      return 'secret';
    default:
      return 'none';
  }
}

export class ExpoBiometricAuthAdapter implements BiometricAuthPort {
  public async isAvailable(): Promise<boolean> {
    return (await this.currentMode()) !== 'unsecured';
  }

  public async authenticate(promptMessage: string): Promise<BiometricAuthResult> {
    const mode = await this.currentMode();
    if (mode === 'unsecured') {
      return { authenticated: false, method: 'unavailable', deviceNotSecured: true };
    }

    const result = await LocalAuthentication.authenticateAsync({
      promptMessage,
      cancelLabel: i18n.t('biometric.cancel'),
      fallbackLabel: i18n.t('biometric.useDeviceCode'),
      disableDeviceFallback: false,
    });

    const method = mode === 'biometric' ? 'biometric' : 'passcode';
    return result.success
      ? { authenticated: true, method }
      : { authenticated: false, method, reason: result.error };
  }

  private async currentMode(): Promise<LocalAuthenticationMode> {
    const [hasHardware, isEnrolled, level] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
      LocalAuthentication.getEnrolledLevelAsync(),
    ]);
    return evaluateLocalAuthentication({ hasHardware, isEnrolled, securityLevel: toSecurityLevel(level) });
  }
}
