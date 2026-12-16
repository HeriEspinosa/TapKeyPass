/**
 * Átomo del isotipo TapKeyPass (Dirección B · Llave): el contorno de un teléfono cuyo
 * costado derecho tiene los dientes de una llave, y un punto que es la pantalla que se
 * enciende al aprobar. Decorativo (aria-hidden): el nombre de la marca siempre va en texto.
 * Los colores salen de tokens: contorno `ink`, punto `brand` (lima en oscuro, bosque en claro).
 * Autor: Ing. Heri Espinosa
 */

import React from 'react';
import { BRAND_MARK_DOT, BRAND_MARK_OUTLINE_PATH } from '../../common/brand-mark.js';

export { BRAND_MARK_OUTLINE_PATH };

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
    <circle cx={BRAND_MARK_DOT.cx} cy={BRAND_MARK_DOT.cy} r={BRAND_MARK_DOT.r} className="fill-brand" />
  </svg>
));

BrandMark.displayName = 'BrandMark';
