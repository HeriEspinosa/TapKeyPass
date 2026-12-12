/**
 * Átomo de insignia de estado con contraste WCAG AA y soporte semántico accesible.
 * Autor: Ing. Heri Espinosa
 */

import React from 'react';
import type { PairingStatus } from '../../core/internal-messages.js';

interface StatusBadgeProps {
  readonly status: PairingStatus;
  readonly label: string;
}

const STATUS_STYLE_MAP: Record<PairingStatus, string> = {
  paired: 'bg-success-soft text-success-ink border-success',
  awaiting_scan: 'bg-info-soft text-info-ink border-info',
  connecting: 'bg-warning-soft text-warning-ink border-warning',
  handshaking: 'bg-brand-soft text-brand-ink border-brand',
  disconnected: 'bg-panel-elevated text-muted border-line',
  error: 'bg-danger-soft text-danger-ink border-danger',
};

const DOT_STYLE_MAP: Record<PairingStatus, string> = {
  paired: 'bg-success',
  awaiting_scan: 'bg-info motion-safe:animate-pulse',
  connecting: 'bg-warning motion-safe:animate-pulse',
  handshaking: 'bg-brand motion-safe:animate-pulse',
  disconnected: 'bg-muted',
  error: 'bg-danger',
};

export const StatusBadge: React.FC<StatusBadgeProps> = React.memo(({ status, label }) => {
  return (
    <span
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${STATUS_STYLE_MAP[status]}`}
    >
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${DOT_STYLE_MAP[status]}`} />
      <span>{label}</span>
    </span>
  );
});

StatusBadge.displayName = 'StatusBadge';
