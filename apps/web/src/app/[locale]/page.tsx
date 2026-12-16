/**
 * Portada: el toque, lo que no hacemos, capacidades, criptografía y llamada final.
 * Autor: Ing. Heri Espinosa
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { siteConfig } from '../../common/config/site';
import { resolveLocale } from '../../common/i18n/locale';
import { softwareApplicationJsonLd } from '../../common/seo/json-ld';
import { buildPageMetadata } from '../../common/seo/metadata';
import { localizedPath } from '../../common/seo/paths';
import { JsonLd } from '../../components/atoms/JsonLd';
import { CapabilityGrid } from '../../components/organisms/CapabilityGrid';
import { ClosingCta } from '../../components/organisms/ClosingCta';
import { CryptoStrip } from '../../components/organisms/CryptoStrip';
import { NonGoals } from '../../components/organisms/NonGoals';
import { TapHero } from '../../components/organisms/TapHero';
import { TapSteps } from '../../components/organisms/TapSteps';

export async function generateMetadata({ params }: PageProps<'/[locale]'>): Promise<Metadata> {
  return buildPageMetadata(await resolveLocale(params), 'home');
}

export default async function HomePage({ params }: PageProps<'/[locale]'>) {
  const locale = await resolveLocale(params);
  const t = await getTranslations('Home.closing');
  const tPages = await getTranslations('Pages.home');

  return (
    <>
      <JsonLd
        data={softwareApplicationJsonLd({
          name: 'TapKeyPass',
          description: tPages('description'),
          url: `${siteConfig.url}${localizedPath(locale, '/')}`,
          inLanguage: locale,
        })}
      />
      <TapHero />
      <TapSteps />
      <NonGoals />
      <CapabilityGrid />
      <CryptoStrip />
      <ClosingCta
        title={t('title')}
        body={t('body')}
        primary={{ href: '/download', label: t('primaryCta') }}
        secondary={{ href: '/faq', label: t('secondaryCta') }}
      />
    </>
  );
}
