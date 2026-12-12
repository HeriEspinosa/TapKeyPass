/**
 * Política de autenticación local del teléfono (núcleo puro, sin SDK nativo).
 * Autor: Ing. Heri Espinosa
 *
 * Corrige el fallo de la versión anterior, que daba por autenticado a un teléfono SIN hardware
 * biométrico y abría la bóveda sin pedir nada. Ahora:
 * - Con biometría registrada → se pide biometría (con el PIN del sistema como respaldo).
 * - Sin biometría pero con PIN, patrón o contraseña del sistema → se pide ese código.
 * - Sin ningún bloqueo de pantalla → se RECHAZA: una bóveda de contraseñas no puede quedar
 *   protegida solo por tener el teléfono en la mano. El usuario debe configurar un bloqueo.
 */

/** Nivel de seguridad que reporta el sistema operativo (espejo de `SecurityLevel` de Expo). */
export type DeviceSecurityLevel = 'none' | 'secret' | 'biometric_weak' | 'biometric_strong';

export type LocalAuthenticationMode = 'biometric' | 'device_credential' | 'unsecured';

export interface LocalAuthenticationCapabilities {
  readonly hasHardware: boolean;
  readonly isEnrolled: boolean;
  readonly securityLevel: DeviceSecurityLevel;
}

export function evaluateLocalAuthentication(
  capabilities: LocalAuthenticationCapabilities,
): LocalAuthenticationMode {
  if (capabilities.securityLevel === 'none') {
    return 'unsecured';
  }
  if (capabilities.hasHardware && capabilities.isEnrolled) {
    return 'biometric';
  }
  return 'device_credential';
}
