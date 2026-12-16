/**
 * «Prensa»: ficha técnica, descripción, logotipos descargables, reglas, colores y tipografía.
 * Autor: Ing. Heri Espinosa
 *
 * Los colores se pintan con atributos `fill` de SVG tomados de `THEME` (tokens): ni hex escritos
 * a mano ni estilos inline. Los SVG de logotipos los copia `pnpm brand:assets` desde
 * `design-app/logo/` a `public/brand/`.
 */
import { THEME } from '@tapkeypass/design-tokens';
import { Download } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { siteConfig } from '../../../common/config/site';
import { resolveLocale } from '../../../common/i18n/locale';
import { buildPageMetadata } from '../../../common/seo/metadata';
import { KeyEdge } from '../../../components/atoms/KeyEdge';
import { SectionHeading } from '../../../components/molecules/SectionHeading';

const FACTS = ['name', 'category', 'platforms', 'crypto', 'languages', 'creator'] as const;
const RULES = ['spacing', 'minimum', 'name', 'noEffects'] as const;

/** Cada logotipo con el fondo sobre el que debe verse (el inverso, sobre Pino). */
const ASSETS = [
  { id: 'isotipo', file: 'isotipo.svg', dark: false, wide: false },
  { id: 'isotipoInverso', file: 'isotipo-inverso.svg', dark: true, wide: false },
  { id: 'logotipo', file: 'logotipo.svg', dark: false, wide: true },
  { id: 'appIcon', file: 'app-icon-redondeado.svg', dark: false, wide: false },
] as const;

const SWATCHES = [
  { id: 'pino', color: THEME.color.light.ink },
  { id: 'niebla', color: THEME.color.light.surface },
  { id: 'lima', color: THEME.color.dark.brand },
  { id: 'bosque', color: THEME.color.light.brand },
  { id: 'musgo', color: THEME.color.light.muted },
  { id: 'salvia', color: THEME.color.dark.muted },
] as const;

const TYPEFACES = [
  { id: 'display', className: 'font-display font-bold' },
  { id: 'body', className: 'font-sans' },
  { id: 'mono', className: 'font-mono' },
] as const;

export async function generateMetadata({ params }: PageProps<'/[locale]/press'>): Promise<Metadata> {
  return buildPageMetadata(await resolveLocale(params), 'press');
}

export default async function PressPage({ params }: PageProps<'/[locale]/press'>) {
  await resolveLocale(params);
  const t = await getTranslations('Press');

  return (
    <>
      <div className="tkp-container py-16 sm:py-20">
        <SectionHeading level="h1" eyebrow={t('header.eyebrow')} title={t('header.title')} lead={t('header.lead')} />
      </div>

      <div className="tkp-container grid gap-12 pb-16 lg:grid-cols-2">
        <section aria-labelledby="facts-title">
          <h2 id="facts-title" className="font-display text-2xl font-bold text-ink">
            {t('facts.title')}
          </h2>
          <dl className="mt-6 divide-y divide-line border-y border-line">
            {FACTS.map((id) => (
              <div key={id} className="grid gap-1 py-4 sm:grid-cols-[1fr_2fr] sm:gap-6">
                <dt className="text-muted">{t(`facts.items.${id}.label`)}</dt>
                <dd className="text-ink">{t(`facts.items.${id}.value`)}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section aria-labelledby="boilerplate-title">
          <h2 id="boilerplate-title" className="font-display text-2xl font-bold text-ink">
            {t('boilerplate.title')}
          </h2>
          <h3 className="mt-6 font-mono text-xs font-medium uppercase tracking-wider text-muted">
            {t('boilerplate.shortLabel')}
          </h3>
          <p className="mt-2 leading-relaxed text-ink">{t('boilerplate.short')}</p>
          <h3 className="mt-6 font-mono text-xs font-medium uppercase tracking-wider text-muted">
            {t('boilerplate.longLabel')}
          </h3>
          <p className="mt-2 leading-relaxed text-ink">{t('boilerplate.long')}</p>
        </section>
      </div>

      <section aria-labelledby="assets-title">
        <KeyEdge />
        <div className="bg-panel">
          <div className="tkp-container py-16">
            <SectionHeading id="assets-title" title={t('assets.title')} lead={t('assets.lead')} />
            <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {ASSETS.map((asset) => (
                <li key={asset.id} className="flex flex-col rounded-lg border border-line bg-surface">
                  <div
                    className={`flex h-40 items-center justify-center rounded-t-lg ${asset.dark ? 'bg-qr-ink' : 'bg-qr-paper'}`}
                  >
                    <img
                      src={`/brand/${asset.file}`}
                      alt=""
                      width={asset.wide ? 180 : 80}
                      height={asset.wide ? 40 : 80}
                      loading="lazy"
                    />
                  </div>
                  <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                    <h3 className="font-semibold text-ink">{t(`assets.items.${asset.id}`)}</h3>
                    <a
                      href={`/brand/${asset.file}`}
                      download
                      className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-brand-ink underline underline-offset-4"
                    >
                      <Download aria-hidden="true" className="size-4" />
                      {t('assets.download')}
                      <span className="sr-only">: {t(`assets.items.${asset.id}`)}</span>
                    </a>
                  </div>
                </li>
              ))}
            </ul>

            <h3 className="mt-14 font-display text-xl font-semibold text-ink">{t('rules.title')}</h3>
            <ul className="tkp-tooth-list mt-4 flex max-w-3xl flex-col gap-2 text-muted">
              {RULES.map((id) => (
                <li key={id}>{t(`rules.items.${id}`)}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <div className="tkp-container grid gap-12 py-16 sm:py-20 lg:grid-cols-2">
        <section aria-labelledby="colors-title">
          <h2 id="colors-title" className="font-display text-2xl font-bold text-ink">
            {t('colors.title')}
          </h2>
          <ul className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3">
            {SWATCHES.map((swatch) => (
              <li key={swatch.id}>
                <svg viewBox="0 0 120 64" className="h-16 w-full rounded-md border border-line" aria-hidden="true">
                  <rect width="120" height="64" fill={swatch.color} />
                </svg>
                <p className="mt-2 font-semibold text-ink">{t(`colors.items.${swatch.id}`)}</p>
                <p className="font-mono text-sm text-muted">{swatch.color}</p>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="type-title">
          <h2 id="type-title" className="font-display text-2xl font-bold text-ink">
            {t('typography.title')}
          </h2>
          <ul className="mt-6 flex flex-col gap-5">
            {TYPEFACES.map((face) => (
              <li key={face.id} className="border-b border-line pb-4">
                <p className={`text-2xl text-ink ${face.className}`}>{t(`typography.items.${face.id}`)}</p>
              </li>
            ))}
          </ul>
          <p className="mt-8 text-muted">
            {siteConfig.contactEmail ? (
              <>
                {t('contact.withEmail')}{' '}
                <a
                  href={`mailto:${siteConfig.contactEmail}`}
                  className="font-semibold break-all text-brand-ink underline underline-offset-4"
                >
                  {siteConfig.contactEmail}
                </a>
              </>
            ) : (
              t('contact.withoutEmail')
            )}
          </p>
        </section>
      </div>
    </>
  );
}
