/**
 * Datos públicos del proyecto TapKeyPass: licencia, código fuente y contacto de seguridad.
 * Autor: Ing. Heri Espinosa
 *
 * Fuente única para el sitio, la consola, el relay y las apps (Fase 8):
 * - Licencia: GNU AGPL v3 o posterior. Quien ofrezca una versión MODIFICADA como servicio en red
 *   debe ofrecer su código a quienes la usen (sección 13); por eso la consola y el relay muestran
 *   un enlace al código fuente, configurable para que cada instalación apunte al suyo.
 * - Seguridad: dónde reportar vulnerabilidades y en cuánto tiempo se responde (ver `SECURITY.md`).
 */

export const PROJECT = {
  NAME: 'TapKeyPass',
  /** Identificador SPDX de la licencia de todo el código del monorepo. */
  LICENSE_SPDX: 'AGPL-3.0-or-later',
  LICENSE_URL: 'https://www.gnu.org/licenses/agpl-3.0.html',
  /** Repositorio del código fuente de la versión oficial. */
  SOURCE_URL: 'https://github.com/HeriEspinosa/TapKeyPass',
  /** Buzón para reportes de seguridad (divulgación responsable). */
  SECURITY_CONTACT_EMAIL: 'ing.espinosareyes@gmail.com',
  /** Compromiso de primera respuesta a un reporte de seguridad, en horas. */
  SECURITY_RESPONSE_HOURS: { MIN: 48, MAX: 72 },
} as const;
