/**
 * Átomo de botón interactivo accesible WCAG AA (foco visible, tamaño táctil >= 40 px).
 * Autor: Ing. Heri Espinosa
 */

import React from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

interface ActionButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant;
  readonly fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-brand text-on-brand hover:bg-brand-hover border-transparent shadow-sm',
  secondary:
    'bg-panel-elevated text-ink hover:bg-brand-soft border-line',
  danger:
    'bg-danger text-on-danger hover:bg-danger-hover border-transparent',
  ghost:
    'bg-transparent text-muted hover:text-ink hover:bg-panel-elevated border-line',
};

export const ActionButton: React.FC<ActionButtonProps> = React.memo(
  ({ variant = 'primary', fullWidth = false, className = '', children, ...rest }) => {
    return (
      <button
        type="button"
        className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50 ${VARIANT_CLASSES[variant]} ${fullWidth ? 'w-full' : ''} ${className}`}
        {...rest}
      >
        {children}
      </button>
    );
  },
);

ActionButton.displayName = 'ActionButton';
