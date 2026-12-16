/**
 * «Cómo funciona»: emparejamiento (una vez) y los cuatro flujos diarios en pestañas.
 * Autor: Ing. Heri Espinosa
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { resolveLocale } from '../../../common/i18n/locale';
import { buildPageMetadata } from '../../../common/seo/metadata';
import { FLOW_IDS, FLOW_STEP_IDS, SETUP_STEP_IDS } from '../../../core/features';
import { KeyEdge } from '../../../components/atoms/KeyEdge';
import { NumberedStep } from '../../../components/molecules/NumberedStep';
import { SectionHeading } from '../../../components/molecules/SectionHeading';
import { ClosingCta } from '../../../components/organisms/ClosingCta';
import { FlowTabs } from '../../../components/organisms/FlowTabs';

export async function generateMetadata({ params }: PageProps<'/[locale]/how-it-works'>): Promise<Metadata> {
  return buildPageMetadata(await resolveLocale(params), 'howItWorks');
}

export default async function HowItWorksPage({ params }: PageProps<'/[locale]/how-it-works'>) {
  await resolveLocale(params);
  const t = await getTranslations('HowItWorks');
  const tClosing = await getTranslations('Home.closing');
  const tNav = await getTranslations('Nav');

  const tabs = FLOW_IDS.map((flowId) => ({
    id: flowId,
    label: t(`flows.items.${flowId}.label`),
    panel: (
      <ol className="grid gap-8 md:grid-cols-3">
        {FLOW_STEP_IDS.map((stepId, index) => (
          <NumberedStep key={stepId} index={index + 1} body={t(`flows.items.${flowId}.steps.${stepId}`)} />
        ))}
      </ol>
    ),
  }));

  return (
    <>
      <div className="tkp-container py-16 sm:py-20">
        <SectionHeading
          level="h1"
          eyebrow={t('header.eyebrow')}
          title={t('header.title')}
          lead={t('header.lead')}
        />
      </div>

      <section aria-labelledby="setup-title">
        <KeyEdge />
        <div className="bg-panel">
          <div className="tkp-container py-16">
            <SectionHeading id="setup-title" title={t('setup.title')} lead={t('setup.lead')} />
            <ol className="mt-10 grid gap-8 md:grid-cols-3">
              {SETUP_STEP_IDS.map((stepId, index) => (
                <NumberedStep
                  key={stepId}
                  index={index + 1}
                  title={t(`setup.steps.${stepId}.title`)}
                  body={t(`setup.steps.${stepId}.body`)}
                />
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section aria-labelledby="flows-title" className="tkp-container py-16 sm:py-20">
        <SectionHeading id="flows-title" title={t('flows.title')} lead={t('flows.lead')} />
        <div className="mt-10">
          <FlowTabs label={t('flows.tabsLabel')} tabs={tabs} />
        </div>
        <aside className="mt-14 rounded-lg border-l-4 border-brand bg-panel p-6">
          <h2 className="font-display text-xl font-semibold text-ink">{t('fallback.title')}</h2>
          <p className="mt-2 max-w-3xl leading-relaxed text-muted">{t('fallback.body')}</p>
        </aside>
      </section>

      <ClosingCta
        title={tClosing('title')}
        body={tClosing('body')}
        primary={{ href: '/download', label: tClosing('primaryCta') }}
        secondary={{ href: '/security', label: tNav('security') }}
      />
    </>
  );
}
