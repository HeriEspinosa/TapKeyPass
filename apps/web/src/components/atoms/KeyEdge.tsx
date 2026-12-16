/**
 * Átomo: borde dentado como el «paletón» de una llave.
 * Autor: Ing. Heri Espinosa
 *
 * Firma visual propia del sitio: separa secciones con los dientes de la llave del isotipo en
 * lugar de con degradados u ondas. Se pinta con el color de fondo de la sección que viene
 * debajo (`fill-panel` por defecto). Es puramente decorativo.
 */

const KEY_BITTING_PATH =
  'M0 24 V14 H180 V5 H214 V14 H300 V0 H326 V14 H520 V7 H556 V14 H760 V2 H784 V9 H812 V14 H1010 V5 H1046 V14 H1200 V24 Z';

interface KeyEdgeProps {
  readonly className?: string;
}

export function KeyEdge({ className = 'fill-panel' }: KeyEdgeProps) {
  return (
    <svg
      viewBox="0 0 1200 24"
      preserveAspectRatio="none"
      className={`block h-4 w-full sm:h-6 ${className}`}
      aria-hidden="true"
      focusable="false"
    >
      <path d={KEY_BITTING_PATH} />
    </svg>
  );
}
