/**
 * Precios del sitio: lee `config/pricing.json` y lo valida con Zod durante el build.
 * Autor: Ing. Heri Espinosa
 *
 * Para publicar precios no hay que tocar código: se edita `apps/web/config/pricing.json`
 * (esquema y ejemplos en `docs/USER_MANUAL.md`, sección «Precios y pagos») y se vuelve a
 * compilar. Si el archivo no es válido, el build se detiene con el motivo.
 *
 * `planOffer` traduce la configuración a lo que muestra cada tarjeta de plan; el formato de
 * moneda y los textos los pone la página según el idioma.
 */
import {
  PricingConfigSchema,
  type BillingPeriod,
  type PaymentProvider,
  type PlanId,
  type PricingConfig,
} from '@tapkeypass/shared-types';
import rawPricing from '../../config/pricing.json';

export const pricingConfig: PricingConfig = PricingConfigSchema.parse(rawPricing);

/** Nombre comercial de cada proveedor (marca registrada de su dueño; no se traduce). */
export const PAYMENT_PROVIDER_NAMES: Readonly<Record<PaymentProvider, string>> = {
  stripe: 'Stripe',
  mercadopago: 'Mercado Pago',
  paddle: 'Paddle',
  lemonsqueezy: 'Lemon Squeezy',
};

export interface OfferPrice {
  readonly period: BillingPeriod;
  readonly amount: number;
  readonly perSeat: boolean;
  readonly checkoutUrl: string | null;
}

export type PlanOffer =
  | { readonly kind: 'free' }
  | { readonly kind: 'toBeAnnounced' }
  | { readonly kind: 'contactSales' }
  | { readonly kind: 'priced'; readonly prices: readonly OfferPrice[] };

const PERIOD_ORDER: Readonly<Record<BillingPeriod, number>> = { monthly: 0, yearly: 1, once: 2 };

export function planOffer(planId: PlanId, config: PricingConfig = pricingConfig): PlanOffer {
  if (planId === 'free') {
    return { kind: 'free' };
  }
  const pricing = config.plans[planId];
  if (pricing.mode !== 'priced') {
    return { kind: pricing.mode };
  }
  return {
    kind: 'priced',
    prices: [...pricing.prices]
      .sort((a, b) => PERIOD_ORDER[a.period] - PERIOD_ORDER[b.period])
      .map((price) => ({ period: price.period, amount: price.amount, perSeat: price.perSeat, checkoutUrl: price.checkoutUrl ?? null })),
  };
}

/** ¿Hay al menos un enlace de pago publicado? (decide si se muestra la nota sobre el procesador). */
export function hasCheckout(config: PricingConfig = pricingConfig): boolean {
  return Object.values(config.plans).some(
    (pricing) => pricing.mode === 'priced' && pricing.prices.some((price) => price.checkoutUrl !== undefined),
  );
}
