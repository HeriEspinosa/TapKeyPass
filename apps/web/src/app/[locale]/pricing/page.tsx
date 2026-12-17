/**
 * «Planes»: tarjetas por plan y comparación completa.
 * Autor: Ing. Heri Espinosa
 *
 * Fase 8: los precios salen de `config/pricing.json` (validado en el build). Cada plan de pago
 * muestra «Precio por anunciar», «Hablemos» o sus precios con el formato de moneda del idioma,
 * y, si hay enlace, el botón que lleva a la página de pago del proveedor.
 */
import { Info } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { siteConfig } from '../../../common/config/site';
import { resolveLocale } from '../../../common/i18n/locale';
import { buildPageMetadata } from '../../../common/seo/metadata';
import { featuresForPlan, isLimitedFeature, PLAN_FEATURE_MATRIX, PLANS, type PlanId } from '@tapkeypass/shared-types';
import { PlanCard, type PlanCardPurchase } from '../../../components/molecules/PlanCard';
import { hasCheckout, PAYMENT_PROVIDER_NAMES, planOffer, pricingConfig, type OfferPrice } from '../../../core/pricing';
import { SectionHeading } from '../../../components/molecules/SectionHeading';
import { PlanComparisonTable } from '../../../components/organisms/PlanComparisonTable';

export async function generateMetadata({ params }: PageProps<'/[locale]/pricing'>): Promise<Metadata> {
  return buildPageMetadata(await resolveLocale(params), 'pricing');
}

export default async function PricingPage({ params }: PageProps<'/[locale]/pricing'>) {
  await resolveLocale(params);
  const t = await getTranslations('Pricing');
  const format = await getFormatter();

  /** «2,99 US$ / mes por persona», según el idioma. */
  const priceText = (price: OfferPrice): string => {
    const amount = format.number(price.amount, { style: 'currency', currency: pricingConfig.currency });
    const text = t(`period.${price.period}`, { amount });
    return price.perSeat ? `${text} ${t('perSeat')}` : text;
  };

  /** Precio principal, líneas extra y botones de compra de un plan. */
  const offerFor = (planId: PlanId, planName: string) => {
    const offer = planOffer(planId);
    switch (offer.kind) {
      case 'free':
        return { price: t('price.free'), priceLines: [], purchases: [], cta: { href: '/download', label: t('cta.free') } };
      case 'toBeAnnounced':
        return { price: t('price.toBeAnnounced'), priceLines: [], purchases: [], cta: { href: '/roadmap', label: t('cta.paid') } };
      case 'contactSales':
        return {
          price: t('price.contactSales'),
          priceLines: [],
          purchases: [],
          cta: siteConfig.contactEmail
            ? { href: `mailto:${siteConfig.contactEmail}`, label: t('cta.contact') }
            : { href: '/business', label: t('cta.business') },
        };
      case 'priced': {
        const [first, ...rest] = offer.prices;
        const purchases: PlanCardPurchase[] = offer.prices.flatMap((price) =>
          price.checkoutUrl
            ? [{ href: price.checkoutUrl, label: t(`buy.${price.period}`), ariaLabel: t('buyA11y', { action: t(`buy.${price.period}`), plan: planName }) }]
            : [],
        );
        return {
          price: first ? priceText(first) : t('price.toBeAnnounced'),
          priceLines: rest.map(priceText),
          purchases,
          cta: { href: '/download', label: t('cta.free') },
        };
      }
    }
  };

  return (
    <>
      <div className="tkp-container py-16 sm:py-20">
        <SectionHeading level="h1" eyebrow={t('header.eyebrow')} title={t('header.title')} lead={t('header.lead')} />
        <p className="mt-8 flex max-w-3xl gap-3 rounded-md bg-info-soft p-4 text-info-ink">
          <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0" strokeWidth={2} />
          <span>{t('note')}</span>
        </p>
        {pricingConfig.provider && hasCheckout() ? (
          <p className="mt-4 max-w-3xl text-muted">{t('paymentNote', { provider: PAYMENT_PROVIDER_NAMES[pricingConfig.provider] })}</p>
        ) : null}
      </div>

      <section aria-labelledby="plans-title" className="tkp-container">
        <h2 id="plans-title" className="sr-only">
          {t('header.eyebrow')}
        </h2>
        <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          {PLANS.map((plan) => {
            const name = t(`plans.${plan.id}.name`);
            const offer = offerFor(plan.id, name);
            return (
            <li key={plan.id}>
              <PlanCard
                name={name}
                summary={t(`plans.${plan.id}.summary`)}
                price={offer.price}
                priceLines={offer.priceLines}
                purchases={offer.purchases}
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
                cta={offer.cta}
              />
            </li>
            );
          })}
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
