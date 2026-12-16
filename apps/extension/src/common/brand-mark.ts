/**
 * Geometría del isotipo TapKeyPass (Dirección B · Llave) sin dependencias de React.
 * Autor: Ing. Heri Espinosa
 *
 * La comparten el átomo `BrandMark` del Popup y los botones que el Content Script dibuja dentro
 * de los campos de la página (que no debe cargar React).
 */

/** Trazado del contorno (teléfono con dientes de llave) en una retícula de 64×64. */
export const BRAND_MARK_OUTLINE_PATH =
  'M25 6 H39 A7 7 0 0 1 46 13 V30 H40 V36 H46 V41 H42 V47 H46 V51 A7 7 0 0 1 39 58 H25 A7 7 0 0 1 18 51 V13 A7 7 0 0 1 25 6 Z';

/** Punto que representa la pantalla que se enciende al aprobar. */
export const BRAND_MARK_DOT = { cx: 30, cy: 20, r: 5 } as const;
