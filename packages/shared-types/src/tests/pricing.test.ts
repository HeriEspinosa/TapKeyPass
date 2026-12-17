/**
 * Pruebas del modelo de precios configurable y de los datos del proyecto (Fase 8).
 * Autor: Ing. Heri Espinosa
 *
 * - La configuración por defecto es válida y deja todo «por anunciar».
 * - Un precio con enlace exige proveedor, y el enlace debe ser una página https de ESE proveedor
 *   (un subdominio vale; un dominio parecido, otro esquema o credenciales en la URL, no).
 * - Importes positivos con dos decimales, moneda ISO 4217 y periodos sin repetir.
 * - Licencia AGPL y contacto de seguridad como fuente única.
 */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PRICING_CONFIG,
  PROJECT,
  PricingConfigSchema,
  isProviderCheckoutUrl,
  type PricingConfig,
} from '../index.js';

function withPlus(plus: unknown, provider: PricingConfig['provider'] = 'stripe') {
  return { ...DEFAULT_PRICING_CONFIG, provider, plans: { ...DEFAULT_PRICING_CONFIG.plans, plus } };
}

describe('configuración de precios', () => {
  it('la configuración por defecto es válida y no anuncia precios', () => {
    expect(PricingConfigSchema.parse(DEFAULT_PRICING_CONFIG).plans.plus).toEqual({ mode: 'toBeAnnounced' });
  });

  it('acepta precios mensual, anual y pago único con enlaces del proveedor', () => {
    const parsed = PricingConfigSchema.parse(
      withPlus({
        mode: 'priced',
        prices: [
          { period: 'monthly', amount: 2.99, checkoutUrl: 'https://buy.stripe.com/test_abc' },
          { period: 'yearly', amount: 29, checkoutUrl: 'https://buy.stripe.com/test_def' },
          { period: 'once', amount: 79 },
        ],
      }),
    );
    expect(parsed.plans.plus.mode === 'priced' && parsed.plans.plus.prices[0]?.perSeat).toBe(false);
  });

  it('rechaza enlaces sin proveedor, de otro proveedor o de dominios parecidos', () => {
    const priced = (checkoutUrl: string) => ({ mode: 'priced', prices: [{ period: 'monthly', amount: 3, checkoutUrl }] });
    expect(PricingConfigSchema.safeParse(withPlus(priced('https://buy.stripe.com/x'), null)).success).toBe(false);
    expect(PricingConfigSchema.safeParse(withPlus(priced('https://mpago.la/abc'))).success).toBe(false);
    expect(PricingConfigSchema.safeParse(withPlus(priced('https://stripe.com.evil.example/x'))).success).toBe(false);
    expect(PricingConfigSchema.safeParse(withPlus(priced('http://buy.stripe.com/x'))).success).toBe(false);
  });

  it('reconoce las páginas de pago de los cuatro proveedores', () => {
    expect(isProviderCheckoutUrl('stripe', 'https://buy.stripe.com/abc')).toBe(true);
    expect(isProviderCheckoutUrl('mercadopago', 'https://mpago.la/2xYz')).toBe(true);
    expect(isProviderCheckoutUrl('mercadopago', 'https://www.mercadopago.com.mx/subscriptions/checkout?preapproval_plan_id=1')).toBe(true);
    expect(isProviderCheckoutUrl('paddle', 'https://pay.paddle.io/hsc_01')).toBe(true);
    expect(isProviderCheckoutUrl('lemonsqueezy', 'https://mi-tienda.lemonsqueezy.com/checkout/buy/123')).toBe(true);
    expect(isProviderCheckoutUrl('lemonsqueezy', 'https://user:pw@mi-tienda.lemonsqueezy.com/x')).toBe(false);
    expect(isProviderCheckoutUrl('paddle', 'javascript:alert(1)')).toBe(false);
  });

  it('valida importes, moneda y periodos', () => {
    const one = (price: unknown) => withPlus({ mode: 'priced', prices: [price] });
    expect(PricingConfigSchema.safeParse(one({ period: 'monthly', amount: 0 })).success).toBe(false);
    expect(PricingConfigSchema.safeParse(one({ period: 'monthly', amount: 2.999 })).success).toBe(false);
    expect(PricingConfigSchema.safeParse(one({ period: 'weekly', amount: 3 })).success).toBe(false);
    expect(
      PricingConfigSchema.safeParse(withPlus({ mode: 'priced', prices: [{ period: 'monthly', amount: 3 }, { period: 'monthly', amount: 4 }] }))
        .success,
    ).toBe(false);
    expect(PricingConfigSchema.safeParse({ ...DEFAULT_PRICING_CONFIG, currency: 'usd' }).success).toBe(false);
    expect(PricingConfigSchema.safeParse(withPlus({ mode: 'contactSales' }, null)).success).toBe(true);
  });
});

describe('datos del proyecto', () => {
  it('declara la licencia AGPL y el contacto de seguridad', () => {
    expect(PROJECT.LICENSE_SPDX).toBe('AGPL-3.0-or-later');
    expect(PROJECT.SOURCE_URL).toMatch(/^https:\/\//);
    expect(PROJECT.SECURITY_CONTACT_EMAIL).toMatch(/^[^@\s]+@[^@\s]+$/);
    expect(PROJECT.SECURITY_RESPONSE_HOURS.MIN).toBeLessThan(PROJECT.SECURITY_RESPONSE_HOURS.MAX);
  });
});
