/**
 * Átomo del isotipo TapKeyPass (Dirección B · Llave): el contorno de un teléfono cuyo
 * costado derecho tiene los dientes de una llave, y un punto que es la pantalla que se
 * enciende al aprobar. Decorativo (aria-hidden): el nombre de la marca siempre va en texto.
 * Los colores salen de tokens: contorno `ink`, punto `brand` (lima en oscuro, bosque en claro).
 * Autor: Ing. Heri Espinosa
 */

import React from 'react';

/** Trazado del isotipo en una retícula de 64×64. Compartido con los assets de la marca. */
export const BRAND_MARK_OUTLINE_PATH =
  'M25 6 H39 A7 7 0 0 1 46 13 V30 H40 V36 H46 V41 H42 V47 H46 V51 A7 7 0 0 1 39 58 H25 A7 7 0 0 1 18 51 V13 A7 7 0 0 1 25 6 Z';

interface BrandMarkProps {
  readonly className?: string;
}

export const BrandMark: React.FC<BrandMarkProps> = React.memo(({ className = 'h-6 w-6' }) => (
  <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false" className={className}>
    <path
      d={BRAND_MARK_OUTLINE_PATH}
      className="fill-none stroke-ink"
      strokeWidth={5}
      strokeLinejoin="round"
    />
    <circle cx={30} cy={20} r={5} className="fill-brand" />
  </svg>
));

BrandMark.displayName = 'BrandMark';
