/**
 * Organismo: comparación completa de funciones por plan.
 * Autor: Ing. Heri Espinosa
 *
 * Cada celda dice su estado con texto (oculto visualmente cuando hay icono), nunca solo con el
 * icono o el color.
 */
import { Check, Minus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { isLimitedFeature, PLAN_FEATURE_IDS, PLAN_FEATURE_MATRIX, PLAN_IDS } from '@tapkeypass/shared-types';

export function PlanComparisonTable() {
  const t = useTranslations('Pricing');
  const tCommon = useTranslations('Common');
  const captionId = 'plans-caption';

  return (
    <div role="region" aria-labelledby={captionId} tabIndex={0} className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full min-w-[44rem] border-collapse text-left text-sm">
        <caption id={captionId} className="sr-only">
          {t('table.caption')}
        </caption>
        <thead className="bg-panel-elevated">
          <tr>
            <th scope="col" className="px-4 py-3 font-semibold text-ink">
              {t('table.feature')}
            </th>
            {PLAN_IDS.map((planId) => (
              <th key={planId} scope="col" className="px-4 py-3 text-center font-semibold text-ink">
                {t(`plans.${planId}.name`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {PLAN_FEATURE_IDS.map((featureId) => (
            <tr key={featureId} className="border-t border-line bg-panel">
              <th scope="row" className="px-4 py-3 font-medium text-ink">
                {t(`features.${featureId}`)}
              </th>
              {PLAN_IDS.map((planId) => {
                const availability = PLAN_FEATURE_MATRIX[featureId][planId];
                return (
                  <td key={planId} className="px-4 py-3 text-center">
                    {availability === 'limited' && isLimitedFeature(featureId) ? (
                      <span className="text-muted">{t(`limits.${featureId}`)}</span>
                    ) : availability === 'excluded' ? (
                      <>
                        <Minus aria-hidden="true" className="mx-auto size-4 text-muted" strokeWidth={2} />
                        <span className="sr-only">{tCommon('excluded')}</span>
                      </>
                    ) : (
                      <>
                        <Check aria-hidden="true" className="mx-auto size-4 text-success" strokeWidth={2.5} />
                        <span className="sr-only">{tCommon('included')}</span>
                      </>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
