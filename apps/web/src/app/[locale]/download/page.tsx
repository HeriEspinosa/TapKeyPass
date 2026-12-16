/**
 * «Descargas»: plataformas con su estado real y cómo compilarlas hoy desde el código fuente.
 * Autor: Ing. Heri Espinosa
 */
import { Info, Monitor, Smartphone } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { siteConfig } from '../../../common/config/site';
import { resolveLocale } from '../../../common/i18n/locale';
import { buildPageMetadata } from '../../../common/seo/metadata';
import { BUILD_COMMANDS, PLATFORMS, type PlatformKind } from '../../../core/downloads';
import { ButtonLink } from '../../../components/atoms/ButtonLink';
import { CodeLine } from '../../../components/atoms/CodeLine';
import { KeyEdge } from '../../../components/atoms/KeyEdge';
import { StatusBadge } from '../../../components/atoms/StatusBadge';
import { SectionHeading } from '../../../components/molecules/SectionHeading';

const KINDS: readonly PlatformKind[] = ['browser', 'phone'];
const STEPS = ['install', 'extension', 'firefox', 'relay', 'mobile'] as const satisfies readonly (keyof typeof BUILD_COMMANDS)[];

export async function generateMetadata({ params }: PageProps<'/[locale]/download'>): Promise<Metadata> {
  return buildPageMetadata(await resolveLocale(params), 'download');
}

export default async function DownloadPage({ params }: PageProps<'/[locale]/download'>) {
  await resolveLocale(params);
  const t = await getTranslations('Download');

  return (
    <>
      <div className="tkp-container py-16 sm:py-20">
        <SectionHeading level="h1" eyebrow={t('header.eyebrow')} title={t('header.title')} lead={t('header.lead')} />
        <p className="mt-8 flex max-w-3xl gap-3 rounded-md bg-info-soft p-4 text-info-ink">
          <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0" strokeWidth={2} />
          <span>{t('storesNote')}</span>
        </p>
      </div>

      <div className="tkp-container grid gap-10 pb-16 md:grid-cols-2">
        {KINDS.map((kind) => {
          const Icon = kind === 'browser' ? Monitor : Smartphone;
          return (
            <section key={kind} aria-labelledby={`kind-${kind}`}>
              <h2 id={`kind-${kind}`} className="flex items-center gap-2 font-display text-2xl font-bold text-ink">
                <Icon aria-hidden="true" className="size-6 text-brand-ink" strokeWidth={1.75} />
                {t(`kinds.${kind}`)}
              </h2>
              <ul className="mt-5 divide-y divide-line rounded-lg border border-line bg-panel">
                {PLATFORMS.filter((platform) => platform.kind === kind).map((platform) => (
                  <li key={platform.id} className="flex flex-wrap items-center justify-between gap-3 p-5">
                    <div>
                      <h3 className="font-display text-lg font-semibold text-ink">{t(`platforms.${platform.id}.name`)}</h3>
                      <p className="text-sm text-muted">{t(`platforms.${platform.id}.note`)}</p>
                    </div>
                    <StatusBadge tone={platform.status === 'inStore' ? 'success' : 'info'}>
                      {t(`status.${platform.status}`)}
                    </StatusBadge>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <section aria-labelledby="from-source-title">
        <KeyEdge />
        <div className="bg-panel">
          <div className="tkp-container py-16">
            <SectionHeading id="from-source-title" title={t('fromSource.title')} lead={t('fromSource.lead')} />
            <ol className="mt-10 grid max-w-3xl gap-6">
              {STEPS.map((step, index) => (
                <li key={step} className="grid gap-2">
                  <p className="font-semibold text-ink">
                    <span aria-hidden="true" className="mr-3 font-mono text-sm text-brand-ink">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    {t(`fromSource.steps.${step}`)}
                  </p>
                  <CodeLine>{BUILD_COMMANDS[step]}</CodeLine>
                </li>
              ))}
            </ol>
            <p className="mt-8 max-w-3xl leading-relaxed text-muted">{t('fromSource.loadUnpacked')}</p>
            {siteConfig.sourceUrl ? (
              <ButtonLink href={siteConfig.sourceUrl} variant="secondary" className="mt-6">
                {t('fromSource.sourceLink')}
              </ButtonLink>
            ) : null}
          </div>
        </div>
      </section>
    </>
  );
}
