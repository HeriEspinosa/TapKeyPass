/**
 * Molécula de advertencia crítica anti-phishing ante discrepancia de dominio.
 * Autor: Ing. Heri Espinosa
 */

import { AlertTriangle } from 'lucide-react';
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { PendingPhishingAlert } from '../../core/internal-messages.js';
import { ActionButton } from '../atoms/ActionButton.js';

interface PhishingWarningCardProps {
  readonly alert: PendingPhishingAlert;
  readonly busy: boolean;
  readonly onDecision: (decision: 'cancel' | 'override_inject') => void;
}

export const PhishingWarningCard: React.FC<PhishingWarningCardProps> = React.memo(
  ({ alert, busy, onDecision }) => {
    const { t } = useTranslation();

    return (
      <section
        role="alertdialog"
        aria-labelledby="phishing-warning-title"
        className="flex flex-col gap-3 rounded-2xl border border-red-500/60 bg-red-950/60 p-4"
      >
        <div className="flex items-center gap-2 text-red-300">
          <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
          <h2 id="phishing-warning-title" className="text-sm font-bold">
            {t('labels.phishingTitle')}
          </h2>
        </div>

        <p className="text-xs leading-relaxed text-red-100">
          {t('labels.phishingBody', {
            expected: alert.credentialDomain,
            active: alert.activeHostname,
          })}
        </p>

        <div className="flex flex-col gap-2">
          <ActionButton
            variant="danger"
            fullWidth
            disabled={busy}
            onClick={() => onDecision('cancel')}
          >
            {t('actions.cancelBlock')}
          </ActionButton>
          <ActionButton
            variant="ghost"
            fullWidth
            disabled={busy}
            onClick={() => onDecision('override_inject')}
          >
            {t('actions.confirmOverride')}
          </ActionButton>
        </div>
      </section>
    );
  },
);

PhishingWarningCard.displayName = 'PhishingWarningCard';
