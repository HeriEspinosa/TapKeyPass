/**
 * Precios del sitio (Fase 8): el archivo publicado es válido y cada modo se muestra como debe.
 * Autor: Ing. Heri Espinosa
 *
 * - `config/pricing.json` pasa la validación (si no, el build fallaría).
 * - Gratis siempre es gratis; «por anunciar» y «Hablemos» no muestran botones de pago.
 * - Con precios, el orden es mensual → anual → pago único y cada enlace se conserva.
 * - `security.txt` (RFC 9116) publica el contacto, un `Expires` futuro y la política.
 */
import { DEFAULT_PRICING_CONFIG, PROJECT, PricingConfigSchema, type PricingConfig } from '@tapkeypass/shared-types';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GET as securityTxt } from '../app/.well-known/security.txt/route';
import { hasCheckout, planOffer, pricingConfig } from '../core/pricing';

const PRICED: PricingConfig = PricingConfigSchema.parse({
  currency: 'MXN',
  provider: 'mercadopago',
  plans: {
    plus: {
      mode: 'priced',
      prices: [
        { period: 'once', amount: 999 },
        { period: 'monthly', amount: 59, checkoutUrl: 'https://mpago.la/plus-mensual' },
        { period: 'yearly', amount: 590, checkoutUrl: 'https://mpago.la/plus-anual' },
      ],
    },
    teams: { mode: 'priced', prices: [{ period: 'monthly', amount: 79, perSeat: true }] },
    enterprise: { mode: 'contactSales' },
  },
});

describe('precios del sitio', () => {
  it('el archivo publicado es válido', () => {
    const raw: unknown = JSON.parse(readFileSync(new URL('../../config/pricing.json', import.meta.url), 'utf-8'));
    expect(PricingConfigSchema.safeParse(raw).success).toBe(true);
    expect(pricingConfig.currency).toMatch(/^[A-Z]{3}$/);
  });

  it('sin precios decididos, todo queda por anunciar y no hay pagos', () => {
    expect(planOffer('free', DEFAULT_PRICING_CONFIG)).toEqual({ kind: 'free' });
    expect(planOffer('plus', DEFAULT_PRICING_CONFIG)).toEqual({ kind: 'toBeAnnounced' });
    expect(hasCheckout(DEFAULT_PRICING_CONFIG)).toBe(false);
  });

  it('con precios: orden mensual, anual y pago único, con sus enlaces', () => {
    const offer = planOffer('plus', PRICED);
    expect(offer.kind).toBe('priced');
    if (offer.kind === 'priced') {
      expect(offer.prices.map((price) => price.period)).toEqual(['monthly', 'yearly', 'once']);
      expect(offer.prices.map((price) => price.checkoutUrl)).toEqual(['https://mpago.la/plus-mensual', 'https://mpago.la/plus-anual', null]);
    }
    expect(planOffer('teams', PRICED)).toEqual({ kind: 'priced', prices: [{ period: 'monthly', amount: 79, perSeat: true, checkoutUrl: null }] });
    expect(planOffer('enterprise', PRICED)).toEqual({ kind: 'contactSales' });
    expect(hasCheckout(PRICED)).toBe(true);
  });
});

describe('security.txt', () => {
  it('publica contacto, caducidad futura y política', async () => {
    const text = await securityTxt().text();
    expect(text).toContain(`Contact: mailto:${PROJECT.SECURITY_CONTACT_EMAIL}`);
    expect(text).toContain('Preferred-Languages: es, en');
    expect(text).toMatch(/Policy: https:\/\/\S+\/SECURITY\.md/);
    const expires = /Expires: (\S+)/.exec(text)?.[1] ?? '';
    const ms = Date.parse(expires) - Date.now();
    expect(ms).toBeGreaterThan(170 * 86_400_000);
    expect(ms).toBeLessThan(366 * 86_400_000);
  });
});
