/**
 * Molécula del vínculo de confianza con el teléfono.
 * Autor: Ing. Heri Espinosa
 *
 * - `pending`: muestra el código de seguridad para que el usuario lo compare con el del teléfono
 *   y lo confirme ALLÍ (la decisión vive en el dispositivo que guarda la bóveda).
 * - `trusted`: recuerda el código confirmado y explica que la reconexión es automática.
 * El código se anuncia completo a lectores de pantalla y usa fuente monoespaciada.
 */

import { BadgeCheck, Fingerprint } from 'lucide-react';
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { TrustStatus } from '../../core/internal-messages.js';

interface TrustCardProps {
  readonly trustStatus: Exclude<TrustStatus, 'none'>;
  readonly safetyCode: string;
  readonly deviceLabel: string | null;
}

export const TrustCard: React.FC<TrustCardProps> = React.memo(
  ({ trustStatus, safetyCode, deviceLabel }) => {
    const { t } = useTranslation();
    const pending = trustStatus === 'pending';

    return (
      <section
        aria-labelledby="trust-card-title"
        aria-live={pending ? 'polite' : undefined}
        className={`flex flex-col gap-2 rounded-2xl border p-3.5 ${
          pending ? 'border-warning bg-warning-soft' : 'border-line bg-panel'
        }`}
      >
        <div className={`flex items-center gap-2 text-xs font-semibold ${pending ? 'text-warning-ink' : 'text-brand-ink'}`}>
          {pending ? (
            <Fingerprint className="h-4 w-4" aria-hidden="true" />
          ) : (
            <BadgeCheck className="h-4 w-4" aria-hidden="true" />
          )}
          <h2 id="trust-card-title">
            {pending ? t('labels.safetyCodeTitle') : t('labels.trustedDevice', { device: deviceLabel ?? '—' })}
          </h2>
        </div>

        <p
          className={`text-center font-mono tracking-wider text-ink ${pending ? 'text-base font-semibold' : 'text-xs'}`}
          aria-label={t('labels.safetyCodeA11y', { code: safetyCode })}
        >
          {safetyCode}
        </p>

        <p className="text-[11px] leading-relaxed text-muted">
          {pending ? t('labels.safetyCodeHint', { device: deviceLabel ?? '—' }) : t('labels.trustedAutoReconnect')}
        </p>
      </section>
    );
  },
);

TrustCard.displayName = 'TrustCard';
