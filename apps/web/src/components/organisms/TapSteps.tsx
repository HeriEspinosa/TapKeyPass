/**
 * Organismo: «Tres pasos, y el último es tuyo». Abre con el borde dentado de llave.
 * Autor: Ing. Heri Espinosa
 */
import { useTranslations } from 'next-intl';
import { TAP_STEP_IDS } from '../../core/features';
import { KeyEdge } from '../atoms/KeyEdge';
import { NumberedStep } from '../molecules/NumberedStep';
import { SectionHeading } from '../molecules/SectionHeading';

export function TapSteps() {
  const t = useTranslations('Home.steps');

  return (
    <section aria-labelledby="steps-title">
      <KeyEdge />
      <div className="bg-panel">
        <div className="tkp-container py-16 sm:py-20">
          <SectionHeading id="steps-title" eyebrow={t('eyebrow')} title={t('title')} />
          <ol className="mt-12 grid gap-8 md:grid-cols-3">
            {TAP_STEP_IDS.map((stepId, index) => (
              <NumberedStep
                key={stepId}
                index={index + 1}
                title={t(`items.${stepId}.title`)}
                body={t(`items.${stepId}.body`)}
              />
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
