/**
 * Molécula «Llaves de acceso con el teléfono» (Fase 5b).
 * Autor: Ing. Heri Espinosa
 *
 * Interruptor global, desactivado por defecto. Al activarlo, en los sitios donde TapKeyPass
 * está activo, las peticiones de llaves de acceso de la página van al teléfono. Si el teléfono
 * no está conectado o el usuario elige otro método, el navegador usa el suyo.
 */

import { KeySquare } from 'lucide-react';
import React, { useId } from 'react';
import { useTranslation } from 'react-i18next';

interface PasskeyCardProps {
  readonly enabled: boolean;
  readonly busy: boolean;
  readonly onToggle: (enabled: boolean) => void;
}

export const PasskeyCard: React.FC<PasskeyCardProps> = ({ enabled, busy, onToggle }) => {
  const { t } = useTranslation();
  const switchId = useId();
  const hintId = useId();
  return (
    <section className="flex flex-col gap-1.5 rounded-xl border border-line bg-panel p-3">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={switchId} className="flex items-center gap-1.5 text-xs font-semibold text-ink">
          <KeySquare className="h-4 w-4 text-brand-ink" aria-hidden="true" />
          {t('labels.passkeysTitle')}
        </label>
        <input
          id={switchId}
          type="checkbox"
          role="switch"
          aria-describedby={hintId}
          checked={enabled}
          disabled={busy}
          onChange={(event) => onToggle(event.target.checked)}
          className="h-5 w-9 cursor-pointer accent-brand focus-visible:outline-2 focus-visible:outline-focus"
        />
      </div>
      <p id={hintId} className="text-[11px] text-muted">
        {t('labels.passkeysHint')}
      </p>
    </section>
  );
};
