/**
 * Imagen Open Graph de 1200×630 por idioma (`/es/og-image.png`, `/en/og-image.png`), generada
 * una sola vez en el build con `next/og`.
 * Autor: Ing. Heri Espinosa
 *
 * Composición propia: fondo Pino, el isotipo grande a la derecha con su punto Lima y el titular
 * de la marca en Space Grotesk. Los colores salen de los tokens.
 *
 * Nota: `next/og` (Satori) solo entiende estilos como objetos `style`; es un lienzo de imagen,
 * no DOM de la interfaz, así que la regla «sin estilos inline» de la UI no aplica aquí.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { THEME } from '@tapkeypass/design-tokens';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { ImageResponse } from 'next/og';
import { BRAND_MARK_DOT, BRAND_MARK_OUTLINE_PATH } from '../../../common/constants/brand-mark';
import { localeStaticParams } from '../../../common/i18n/locale';
import { routing } from '../../../common/i18n/routing';

export const dynamic = 'force-static';
export const generateStaticParams = localeStaticParams;

const SIZE = { width: 1200, height: 630 } as const;

/** Satori necesita WOFF/TTF: se usan los `.woff` de @fontsource (subconjunto latino). */
function loadFont(packageName: string, fileName: string): Promise<Buffer> {
  return readFile(join(process.cwd(), 'node_modules', '@fontsource', packageName, 'files', fileName));
}

export async function GET(_request: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale: requested } = await params;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  const t = await getTranslations({ locale, namespace: 'Meta' });
  const colors = THEME.color.dark;

  const [displayFont, bodyFont] = await Promise.all([
    loadFont('space-grotesk', 'space-grotesk-latin-700-normal.woff'),
    loadFont('ibm-plex-sans', 'ibm-plex-sans-latin-400-normal.woff'),
  ]);

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '72px 88px',
          backgroundColor: colors.surface,
          color: colors.ink,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', maxWidth: 700 }}>
          <div style={{ fontFamily: 'Space Grotesk', fontSize: 40, color: colors.brand }}>TapKeyPass</div>
          <div style={{ fontFamily: 'Space Grotesk', fontSize: 84, lineHeight: 1.02, marginTop: 28 }}>
            {t('ogTagline')}
          </div>
          <div style={{ fontFamily: 'IBM Plex Sans', fontSize: 30, lineHeight: 1.4, marginTop: 32, color: colors.muted }}>
            {t('ogSubline')}
          </div>
        </div>
        <svg width="300" height="300" viewBox="0 0 64 64">
          <path d={BRAND_MARK_OUTLINE_PATH} fill="none" stroke={colors.ink} strokeWidth={4} strokeLinejoin="round" />
          <circle cx={BRAND_MARK_DOT.cx} cy={BRAND_MARK_DOT.cy} r={BRAND_MARK_DOT.r} fill={colors.brand} />
        </svg>
      </div>
    ),
    {
      ...SIZE,
      fonts: [
        { name: 'Space Grotesk', data: displayFont, weight: 700, style: 'normal' },
        { name: 'IBM Plex Sans', data: bodyFont, weight: 400, style: 'normal' },
      ],
    },
  );
}
