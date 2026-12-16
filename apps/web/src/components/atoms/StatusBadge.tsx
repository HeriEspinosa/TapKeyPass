/**
 * Átomo: etiqueta de estado (Disponible, En desarrollo, Hecho…).
 * Autor: Ing. Heri Espinosa
 *
 * Cada tono usa la pareja «fondo suave + texto» de los tokens, auditada contra WCAG AA.
 * El estado nunca se comunica solo con color: el texto de la etiqueta lo dice.
 */
import type { ReactNode } from 'react';

export type BadgeTone = 'success' | 'info' | 'warning' | 'neutral';

const TONES: Record<BadgeTone, string> = {
  success: 'bg-success-soft text-success-ink',
  info: 'bg-info-soft text-info-ink',
  warning: 'bg-warning-soft text-warning-ink',
  neutral: 'bg-panel-elevated text-muted',
};

interface StatusBadgeProps {
  readonly tone: BadgeTone;
  readonly children: ReactNode;
}

export function StatusBadge({ tone, children }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-sm px-2 py-0.5 font-mono text-xs font-medium tracking-wide ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}
