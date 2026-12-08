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
  paired: 'bg-success/20 text-emerald-300 border-emerald-500/40',
  awaiting_scan: 'bg-accent/20 text-blue-300 border-blue-500/40',
  connecting: 'bg-warning/20 text-amber-300 border-amber-500/40',
  handshaking: 'bg-brand/20 text-teal-300 border-teal-500/40',
  disconnected: 'bg-panel-elevated text-muted border-line',
  error: 'bg-danger/20 text-red-300 border-red-500/40',
};

const DOT_STYLE_MAP: Record<PairingStatus, string> = {
  paired: 'bg-emerald-400',
  awaiting_scan: 'bg-blue-400 animate-pulse',
  connecting: 'bg-amber-400 animate-pulse',
  handshaking: 'bg-teal-400 animate-pulse',
  disconnected: 'bg-slate-400',
  error: 'bg-red-400',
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
