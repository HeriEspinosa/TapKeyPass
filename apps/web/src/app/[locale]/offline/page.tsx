/**
 * Página «sin conexión» que el service worker muestra cuando una página no está en caché.
 * No se indexa (ver `robots.ts` y `robots` de estos metadatos).
 * Autor: Ing. Heri Espinosa
 */
import { CloudOff } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { resolveLocale } from '../../../common/i18n/locale';
import { ButtonLink } from '../../../components/atoms/ButtonLink';

export async function generateMetadata({ params }: PageProps<'/[locale]/offline'>): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'Pages.offline' });
  return { title: t('title'), description: t('description'), robots: { index: false, follow: false } };
}

export default async function OfflinePage({ params }: PageProps<'/[locale]/offline'>) {
  await resolveLocale(params);
  const t = await getTranslations('Offline');

  return (
    <div className="tkp-container flex max-w-xl flex-col items-start py-24">
      <CloudOff aria-hidden="true" className="size-10 text-brand-ink" strokeWidth={1.5} />
      <h1 className="mt-6 font-display text-4xl font-bold tracking-tight text-ink">{t('title')}</h1>
      <p className="mt-4 text-lg leading-relaxed text-muted">{t('body')}</p>
      <ButtonLink href="/" className="mt-8">
        {t('home')}
      </ButtonLink>
    </div>
  );
}
