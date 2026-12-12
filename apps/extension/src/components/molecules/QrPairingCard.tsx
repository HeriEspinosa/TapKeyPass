/**
 * Molécula de renderizado offline de código QR PQ-E2EE con contador regresivo de expiración.
 * Autor: Ing. Heri Espinosa
 */

import { THEME } from '@tapkeypass/design-tokens';
import { DEFAULT_KEM_SUITE, KEM_SUITE_DESCRIPTORS } from '@tapkeypass/shared-types';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import QRCode from 'qrcode';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActionButton } from '../atoms/ActionButton.js';

interface QrPairingCardProps {
  readonly qrUri: string;
  readonly expiresAt: number;
  readonly onRegenerate: () => void;
  readonly busy: boolean;
}

export const QrPairingCard: React.FC<QrPairingCardProps> = React.memo(
  ({ qrUri, expiresAt, onRegenerate, busy }) => {
    const { t } = useTranslation();
    const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
    const [remainingSeconds, setRemainingSeconds] = useState<number>(() =>
      Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)),
    );

    useEffect(() => {
      let active = true;
      void QRCode.toDataURL(qrUri, {
        width: 220,
        margin: 2,
        errorCorrectionLevel: 'M',
        // El QR es siempre oscuro sobre claro (máxima legibilidad para la cámara) en ambos esquemas.
        color: { dark: THEME.color.dark.qrInk, light: THEME.color.dark.qrPaper },
      }).then((dataUrl) => {
        if (active) {
          setQrDataUrl(dataUrl);
        }
      });
      return () => {
        active = false;
      };
    }, [qrUri]);

    useEffect(() => {
      const interval = setInterval(() => {
        setRemainingSeconds(Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)));
      }, 1000);
      return () => clearInterval(interval);
    }, [expiresAt]);

    const isExpired = remainingSeconds <= 0;

    return (
      <section
        aria-label={t('labels.qrTitle')}
        className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-panel p-4"
      >
        <div className="flex items-center gap-2 text-xs font-semibold text-brand-ink">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          <span>{t('labels.qrTitle')}</span>
        </div>

        <div className="rounded-xl bg-qr-paper p-2.5 shadow-md">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={t('labels.qrTitle')}
              width={210}
              height={210}
              className="block h-[210px] w-[210px] rounded-md"
            />
          ) : (
            <div className="flex h-[210px] w-[210px] items-center justify-center text-xs text-qr-ink">
              ...
            </div>
          )}
        </div>

        <p className="text-center text-xs text-muted">
          {t('labels.qrSubtitle', { suite: KEM_SUITE_DESCRIPTORS[DEFAULT_KEM_SUITE].displayName })}{' '}
          <span className={`font-bold ${isExpired ? 'text-danger-ink' : 'text-brand-ink'}`}>
            {remainingSeconds}s
          </span>
        </p>

        <ActionButton
          variant="secondary"
          fullWidth
          disabled={busy}
          onClick={onRegenerate}
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>{t('actions.regenerateQr')}</span>
        </ActionButton>
      </section>
    );
  },
);

QrPairingCard.displayName = 'QrPairingCard';
