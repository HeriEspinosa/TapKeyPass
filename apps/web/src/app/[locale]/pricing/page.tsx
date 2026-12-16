/**
 * «Planes»: tarjetas por plan y comparación completa. Precios de pago «por anunciar».
 * Autor: Ing. Heri Espinosa
 */
import { Info } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { resolveLocale } from '../../../common/i18n/locale';
import { buildPageMetadata } from '../../../common/seo/metadata';
import { featuresForPlan, isLimitedFeature, PLAN_FEATURE_MATRIX, PLANS } from '@tapkeypass/shared-types';
import { PlanCard } from '../../../components/molecules/PlanCard';
import { SectionHeading } from '../../../components/molecules/SectionHeading';
import { PlanComparisonTable } from '../../../components/organisms/PlanComparisonTable';

export async function generateMetadata({ params }: PageProps<'/[locale]/pricing'>): Promise<Metadata> {
  return buildPageMetadata(await resolveLocale(params), 'pricing');
}

export default async function PricingPage({ params }: PageProps<'/[locale]/pricing'>) {
  await resolveLocale(params);
  const t = await getTranslations('Pricing');

  return (
    <>
      <div className="tkp-container py-16 sm:py-20">
        <SectionHeading level="h1" eyebrow={t('header.eyebrow')} title={t('header.title')} lead={t('header.lead')} />
        <p className="mt-8 flex max-w-3xl gap-3 rounded-md bg-info-soft p-4 text-info-ink">
          <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0" strokeWidth={2} />
          <span>{t('note')}</span>
        </p>
      </div>

      <section aria-labelledby="plans-title" className="tkp-container">
        <h2 id="plans-title" className="sr-only">
          {t('header.eyebrow')}
        </h2>
        <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          {PLANS.map((plan) => (
            <li key={plan.id}>
              <PlanCard
                name={t(`plans.${plan.id}.name`)}
                summary={t(`plans.${plan.id}.summary`)}
                price={t(`price.${plan.price}`)}
                statusLabel={t(`status.${plan.status}`)}
                available={plan.status === 'available'}
                highlightedLabel={plan.highlighted ? t('recommended') : undefined}
                features={featuresForPlan(plan.id).map((featureId) => ({
                  id: featureId,
                  label: t(`features.${featureId}`),
                  limit:
                    PLAN_FEATURE_MATRIX[featureId][plan.id] === 'limited' && isLimitedFeature(featureId)
                      ? t(`limits.${featureId}`)
                      : undefined,
                }))}
                cta={
                  plan.id === 'free'
                    ? { href: '/download', label: t('cta.free') }
                    : { href: '/roadmap', label: t('cta.paid') }
                }
              />
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="comparison-title" className="tkp-container py-16 sm:py-20">
        <SectionHeading id="comparison-title" title={t('table.title')} />
        <div className="mt-8">
          <PlanComparisonTable />
        </div>
      </section>
    </>
  );
}
