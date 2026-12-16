/**
 * Geometría del isotipo TapKeyPass (Dirección B · Llave) para dibujarlo en línea con SVG.
 * Autor: Ing. Heri Espinosa
 *
 * La fuente de verdad es `design-app/logo/isotipo.svg`. La prueba `brand-mark.test.ts` compara
 * este trazado con el del SVG fuente y falla si alguno de los dos cambia sin el otro.
 * (La extensión tiene la misma constante en `apps/extension/src/common/brand-mark.ts`; moverla a
 * `@tapkeypass/design-tokens` para compartirla queda propuesto como mejora aparte.)
 */

/** Contorno del teléfono con los dientes de la llave, en una retícula de 64×64. */
export const BRAND_MARK_OUTLINE_PATH =
  'M25 6 H39 A7 7 0 0 1 46 13 V30 H40 V36 H46 V41 H42 V47 H46 V51 A7 7 0 0 1 39 58 H25 A7 7 0 0 1 18 51 V13 A7 7 0 0 1 25 6 Z';

/** Punto que representa la pantalla que se enciende al aprobar. */
export const BRAND_MARK_DOT = { cx: 30, cy: 20, r: 5 } as const;

/** Grosor del trazo en el isotipo estándar. */
export const BRAND_MARK_STROKE_WIDTH = 5;
