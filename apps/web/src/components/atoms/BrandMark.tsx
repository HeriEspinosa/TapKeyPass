/**
 * Átomo: isotipo TapKeyPass dibujado en línea.
 * Autor: Ing. Heri Espinosa
 *
 * El contorno usa el color de tinta y el punto el de marca, así que se adapta solo: Pino + Bosque
 * en modo claro y Menta + Lima en modo oscuro, como pide `design-app/BRAND.md`.
 * Sin `title` es decorativo (oculto a lectores de pantalla); con `title` se anuncia como imagen.
 */
import {
  BRAND_MARK_DOT,
  BRAND_MARK_OUTLINE_PATH,
  BRAND_MARK_STROKE_WIDTH,
} from '../../common/constants/brand-mark';

interface BrandMarkProps {
  readonly className?: string;
  readonly title?: string;
}

export function BrandMark({ className, title }: BrandMarkProps) {
  const labelled = title !== undefined;
  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      role={labelled ? 'img' : undefined}
      aria-hidden={labelled ? undefined : true}
      focusable="false"
    >
      {labelled ? <title>{title}</title> : null}
      <path
        d={BRAND_MARK_OUTLINE_PATH}
        fill="none"
        className="stroke-ink"
        strokeWidth={BRAND_MARK_STROKE_WIDTH}
        strokeLinejoin="round"
      />
      <circle cx={BRAND_MARK_DOT.cx} cy={BRAND_MARK_DOT.cy} r={BRAND_MARK_DOT.r} className="fill-brand" />
    </svg>
  );
}
