/**
 * Molécula «TapKeyPass en este sitio»: activa el botón en los campos y la oferta de guardar
 * accesos de forma permanente, solo para el sitio HTTPS de la pestaña activa.
 * Autor: Ing. Heri Espinosa
 *
 * Al activarlo, el navegador pide al usuario el permiso para ESE sitio (permiso opcional);
 * TapKeyPass no lee ninguna otra página.
 */

import React, { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { SiteAccessState } from '../../common/popup-store.js';

interface SiteAccessCardProps {
  readonly site: SiteAccessState;
  readonly busy: boolean;
  readonly onToggle: (enabled: boolean) => void;
}

export const SiteAccessCard: React.FC<SiteAccessCardProps> = ({ site, busy, onToggle }) => {
  const { t } = useTranslation();
  const switchId = useId();
  const hintId = useId();
  return (
    <section className="flex flex-col gap-1.5 rounded-xl border border-line bg-panel p-3">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={switchId} className="text-xs font-semibold text-ink">
          {t('labels.siteAccessTitle')}
        </label>
        <input
          id={switchId}
          type="checkbox"
          role="switch"
          aria-describedby={hintId}
          checked={site.enabled}
          disabled={busy || site.origin === null}
          onChange={(event) => onToggle(event.target.checked)}
          className="h-5 w-9 cursor-pointer accent-brand focus-visible:outline-2 focus-visible:outline-focus"
        />
      </div>
      <p id={hintId} className="text-[11px] text-muted">
        {site.hostname ? t('labels.siteAccessHint', { host: site.hostname }) : t('labels.siteAccessUnsupported')}
      </p>
      <p className="text-[11px] text-muted">{t('labels.shortcutHint')}</p>
    </section>
  );
};
