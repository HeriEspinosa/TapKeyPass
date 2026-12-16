/**
 * Organismo: tabla «Dónde vive cada dato» y su leyenda.
 * Autor: Ing. Heri Espinosa
 *
 * Tabla real (`<table>` con `caption` y cabeceras `scope`) para que los lectores de pantalla
 * anuncien fila y columna en cada celda. En pantallas estrechas se desplaza en horizontal dentro
 * de una región enfocable con teclado.
 */
import { useTranslations } from 'next-intl';
import {
  DATA_KINDS,
  DATA_LOCATIONS,
  DATA_RESIDENCY,
  RESIDENCY_MODES,
  type ResidencyMode,
} from '../../core/data-residency';
import { type BadgeTone, StatusBadge } from '../atoms/StatusBadge';

const MODE_TONE: Record<ResidencyMode, BadgeTone> = {
  stored: 'success',
  transient: 'info',
  sealed: 'info',
  publicOnly: 'neutral',
  plain: 'warning',
  never: 'neutral',
};

export function DataResidencyTable() {
  const t = useTranslations('Security.residency');
  const captionId = 'residency-caption';

  return (
    <div className="grid gap-8 lg:grid-cols-[2fr_1fr]">
      <div role="region" aria-labelledby={captionId} tabIndex={0} className="overflow-x-auto rounded-lg border border-line">
        <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
          <caption id={captionId} className="sr-only">
            {t('caption')}
          </caption>
          <thead className="bg-panel-elevated">
            <tr>
              <th scope="col" className="px-4 py-3 font-semibold text-ink">
                {t('columns.data')}
              </th>
              {DATA_LOCATIONS.map((location) => (
                <th key={location} scope="col" className="px-4 py-3 font-semibold text-ink">
                  {t(`columns.${location}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {DATA_KINDS.map((kind) => (
              <tr key={kind} className="border-t border-line bg-panel">
                <th scope="row" className="px-4 py-3 font-medium text-ink">
                  {t(`kinds.${kind}`)}
                </th>
                {DATA_LOCATIONS.map((location) => {
                  const mode = DATA_RESIDENCY[kind][location];
                  return (
                    <td key={location} className="px-4 py-3">
                      <StatusBadge tone={MODE_TONE[mode]}>{t(`modes.${mode}.label`)}</StatusBadge>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <h3 className="font-display text-lg font-semibold text-ink">{t('legendTitle')}</h3>
        <dl className="mt-4 flex flex-col gap-4">
          {RESIDENCY_MODES.map((mode) => (
            <div key={mode}>
              <dt>
                <StatusBadge tone={MODE_TONE[mode]}>{t(`modes.${mode}.label`)}</StatusBadge>
              </dt>
              <dd className="mt-1 text-sm text-muted">{t(`modes.${mode}.description`)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
