/**
 * Molécula «Acceso nuevo»: ofrece guardar en el teléfono un inicio de sesión escrito a mano.
 * Autor: Ing. Heri Espinosa
 *
 * Muestra el sitio y el usuario (nunca la contraseña, que no sale del Service Worker hasta que
 * el usuario elige «Guardar en el teléfono»).
 */

import { KeyRound } from 'lucide-react';
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { PendingSaveOffer } from '../../core/internal-messages.js';
import { ActionButton } from '../atoms/ActionButton.js';

interface SaveOfferCardProps {
  readonly offer: PendingSaveOffer;
  readonly busy: boolean;
  readonly onDecision: (decision: 'save' | 'dismiss') => void;
}

export const SaveOfferCard: React.FC<SaveOfferCardProps> = ({ offer, busy, onDecision }) => {
  const { t } = useTranslation();
  return (
    <section
      aria-labelledby="save-offer-title"
      className="flex flex-col gap-2 rounded-2xl border border-brand bg-panel p-3.5"
    >
      <h2 id="save-offer-title" className="flex items-center gap-1.5 text-sm font-semibold text-brand-ink">
        <KeyRound className="h-4 w-4" aria-hidden="true" />
        <span className="truncate">{t('labels.saveOfferTitle', { host: offer.hostname })}</span>
      </h2>
      {offer.status === 'awaiting' ? (
        <>
          <p className="text-xs text-muted">
            {offer.username.length > 0
              ? t('labels.saveOfferBody', { user: offer.username })
              : t('labels.saveOfferBodyNoUser')}
          </p>
          <div className="flex gap-2">
            <ActionButton variant="primary" fullWidth disabled={busy} onClick={() => onDecision('save')}>
              {t('actions.saveToPhone')}
            </ActionButton>
            <ActionButton variant="ghost" disabled={busy} onClick={() => onDecision('dismiss')}>
              {t('actions.notNow')}
            </ActionButton>
          </div>
        </>
      ) : (
        <p className="text-xs text-ink" aria-live="polite">
          {offer.status === 'queued' ? t('labels.saveOfferQueued') : t('labels.saveOfferSent')}
        </p>
      )}
    </section>
  );
};
