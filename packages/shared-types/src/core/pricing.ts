/**
 * Modelo de precios y proveedor de pagos configurables (Fase 8).
 * Autor: Ing. Heri Espinosa
 *
 * Los precios NO viven en el código: los define un archivo de configuración (en el sitio,
 * `apps/web/config/pricing.json`) que se valida con este esquema durante el build. Un error
 * (precio negativo, moneda inexistente, enlace a otro dominio) detiene el build con un mensaje
 * claro en lugar de publicar una página de precios equivocada.
 *
 * Cómo se cobra: con **enlaces de pago alojados** del proveedor elegido (Stripe Payment Links,
 * Mercado Pago, Paddle o Lemon Squeezy). El sitio solo enlaza a la página de pago del proveedor:
 * TapKeyPass nunca ve ni guarda datos de tarjetas y no necesita claves secretas del proveedor.
 * Tras el pago, el operador asigna el plan a la organización (API de administración).
 *
 * Cada plan de pago puede estar en uno de tres modos:
 * - `toBeAnnounced`: «Precio por anunciar» (el valor por defecto).
 * - `contactSales`: «Hablemos» (por ejemplo, Enterprise con relay propio).
 * - `priced`: uno a tres precios (mensual, anual y/o pago único), opcionalmente por persona y
 *   con su enlace de pago.
 */

import { z } from 'zod';

export const PAYMENT_PROVIDERS = ['stripe', 'mercadopago', 'paddle', 'lemonsqueezy'] as const;
export const PaymentProviderSchema = z.enum(PAYMENT_PROVIDERS);
export type PaymentProvider = z.infer<typeof PaymentProviderSchema>;

/**
 * Dominios desde los que cada proveedor sirve sus páginas de pago. Un enlace solo es válido si su
 * host es uno de ellos o un subdominio suyo (por ejemplo, `buy.stripe.com` o
 * `mi-tienda.lemonsqueezy.com`).
 */
export const PAYMENT_PROVIDER_DOMAINS: Readonly<Record<PaymentProvider, readonly string[]>> = {
  stripe: ['stripe.com'],
  mercadopago: [
    'mercadopago.com',
    'mercadopago.com.mx',
    'mercadopago.com.ar',
    'mercadopago.com.br',
    'mercadopago.cl',
    'mercadopago.com.co',
    'mercadopago.com.pe',
    'mercadopago.com.uy',
    'mpago.la',
    'mpago.li',
  ],
  paddle: ['paddle.com', 'paddle.io'],
  lemonsqueezy: ['lemonsqueezy.com'],
};

/** ¿Es `url` una página de pago `https` servida por `provider`? */
export function isProviderCheckoutUrl(provider: PaymentProvider, url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' || parsed.username !== '' || parsed.password !== '') {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  return PAYMENT_PROVIDER_DOMAINS[provider].some((domain) => host === domain || host.endsWith(`.${domain}`));
}

export const BILLING_PERIODS = ['monthly', 'yearly', 'once'] as const;
export const BillingPeriodSchema = z.enum(BILLING_PERIODS);
export type BillingPeriod = z.infer<typeof BillingPeriodSchema>;

/** Importe con como mucho dos decimales (céntimos), positivo y razonable. */
const AmountSchema = z
  .number()
  .positive()
  .max(1_000_000)
  .refine((amount) => Math.abs(amount * 100 - Math.round(amount * 100)) < 1e-6, 'Como mucho dos decimales');

export const PriceOptionSchema = z.object({
  period: BillingPeriodSchema,
  amount: AmountSchema,
  /** `true`: el importe es por persona de la organización (Equipos, Enterprise). */
  perSeat: z.boolean().default(false),
  /** Página de pago alojada del proveedor; sin ella, el precio se muestra sin botón de compra. */
  checkoutUrl: z.string().max(2_048).optional(),
});
export type PriceOption = z.infer<typeof PriceOptionSchema>;

export const PlanPricingSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('toBeAnnounced') }),
  z.object({ mode: z.literal('contactSales') }),
  z.object({
    mode: z.literal('priced'),
    prices: z
      .array(PriceOptionSchema)
      .min(1)
      .max(BILLING_PERIODS.length)
      .refine((prices) => new Set(prices.map((price) => price.period)).size === prices.length, 'Periodo repetido'),
  }),
]);
export type PlanPricing = z.infer<typeof PlanPricingSchema>;

/** Planes de pago (Gratis siempre es gratis y no se configura). */
export const PAID_PLAN_IDS = ['plus', 'teams', 'enterprise'] as const;
export type PaidPlanId = (typeof PAID_PLAN_IDS)[number];

export const PricingConfigSchema = z
  .object({
    /** Código ISO 4217 en mayúsculas (USD, EUR, MXN…). */
    currency: z.string().regex(/^[A-Z]{3}$/),
    /** Proveedor de los enlaces de pago, o `null` si todavía no se cobra en línea. */
    provider: PaymentProviderSchema.nullable(),
    plans: z.object({
      plus: PlanPricingSchema,
      teams: PlanPricingSchema,
      enterprise: PlanPricingSchema,
    }),
  })
  .superRefine((config, context) => {
    for (const planId of PAID_PLAN_IDS) {
      const pricing = config.plans[planId];
      if (pricing.mode !== 'priced') {
        continue;
      }
      pricing.prices.forEach((price, index) => {
        if (price.checkoutUrl === undefined) {
          return;
        }
        const path = ['plans', planId, 'prices', index, 'checkoutUrl'];
        if (config.provider === null) {
          context.addIssue({ code: 'custom', path, message: 'Hay enlaces de pago pero no hay proveedor configurado' });
        } else if (!isProviderCheckoutUrl(config.provider, price.checkoutUrl)) {
          context.addIssue({ code: 'custom', path, message: `El enlace no es una página de pago https de ${config.provider}` });
        }
      });
    }
  });
export type PricingConfig = z.infer<typeof PricingConfigSchema>;

/** Configuración por defecto: ningún precio decidido (lo que el sitio mostraba hasta la Fase 8). */
export const DEFAULT_PRICING_CONFIG: PricingConfig = {
  currency: 'USD',
  provider: null,
  plans: {
    plus: { mode: 'toBeAnnounced' },
    teams: { mode: 'toBeAnnounced' },
    enterprise: { mode: 'toBeAnnounced' },
  },
};
