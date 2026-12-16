/**
 * Organismo: resumen de la criptografía híbrida. Debajo de cada algoritmo se muestra el
 * identificador de suite que usa el código (`@tapkeypass/shared-types`), para que lo que se
 * anuncia y lo que se ejecuta salgan de la misma fuente.
 * Autor: Ing. Heri Espinosa
 */
import { CRYPTO_ALGORITHMS, DEVICE_IDENTITY, KEM_SUITES } from '@tapkeypass/shared-types';
import { ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '../../common/i18n/navigation';
import { SectionHeading } from '../molecules/SectionHeading';

const ROWS = [
  { id: 'channel', codeId: KEM_SUITES.HYBRID_1024 },
  { id: 'identity', codeId: DEVICE_IDENTITY.SIGNATURE_SUITE },
  { id: 'cipher', codeId: CRYPTO_ALGORITHMS.AEAD_PRIMARY },
  { id: 'kdf', codeId: CRYPTO_ALGORITHMS.KDF_VAULT },
] as const;

export function CryptoStrip() {
  const t = useTranslations('Home.crypto');

  return (
    <section aria-labelledby="crypto-title" className="tkp-container grid gap-12 py-16 sm:py-24 lg:grid-cols-2">
      <div>
        <SectionHeading id="crypto-title" eyebrow={t('eyebrow')} title={t('title')} lead={t('lead')} />
        <Link
          href="/security"
          className="mt-8 inline-flex min-h-11 items-center gap-2 font-semibold text-brand-ink underline underline-offset-4"
        >
          {t('cta')}
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </div>
      <dl className="divide-y divide-line border-y border-line">
        {ROWS.map((row) => (
          <div key={row.id} className="grid gap-1 py-5 sm:grid-cols-[1fr_1.2fr] sm:gap-6">
            <dt className="text-muted">{t(`items.${row.id}`)}</dt>
            <dd>
              <span className="block font-display text-lg font-semibold text-ink">{t(`values.${row.id}`)}</span>
              <code className="mt-1 block font-mono text-xs text-muted">{row.codeId}</code>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
