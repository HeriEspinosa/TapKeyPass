/**
 * Molécula «QR de contacto»: dibuja con SVG la tarjeta que otro teléfono escanea.
 * Autor: Ing. Heri Espinosa
 *
 * - Usa `qrcode` (la misma librería y versión que la extensión) solo para calcular la matriz;
 *   el dibujo es un único `Path` de `react-native-svg`, sin imágenes ni red.
 * - Siempre se pinta con los colores del esquema CLARO de la marca (tinta sobre superficie):
 *   un QR invertido en modo oscuro falla en muchas cámaras.
 * - Deja un margen de 4 módulos (zona de silencio que exige el estándar).
 */

import { THEME } from '@tapkeypass/design-tokens';
import QRCode from 'qrcode';
import React, { useMemo } from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

const QUIET_ZONE = 4;

interface ContactQrCodeProps {
  readonly value: string;
  readonly size: number;
  readonly accessibilityLabel: string;
}

/** Ruta SVG con un cuadrado de 1×1 por cada módulo oscuro. */
function qrPath(value: string): { readonly path: string; readonly modules: number } {
  const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  const parts: string[] = [];
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (qr.modules.get(row, col)) {
        parts.push(`M${col + QUIET_ZONE} ${row + QUIET_ZONE}h1v1h-1z`);
      }
    }
  }
  return { path: parts.join(''), modules: size + QUIET_ZONE * 2 };
}

export const ContactQrCode = React.memo<ContactQrCodeProps>(({ value, size, accessibilityLabel }) => {
  const { path, modules } = useMemo(() => qrPath(value), [value]);
  const light = THEME.color.light;
  return (
    <Svg
      width={size}
      height={size}
      viewBox={`0 0 ${modules} ${modules}`}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
    >
      <Rect x={0} y={0} width={modules} height={modules} fill={light.surface} />
      <Path d={path} fill={light.ink} />
    </Svg>
  );
});

ContactQrCode.displayName = 'ContactQrCode';
