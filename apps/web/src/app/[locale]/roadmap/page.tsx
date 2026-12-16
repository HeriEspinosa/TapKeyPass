/**
 * «Roadmap»: hitos agrupados por estado real (hecho, en construcción, siguiente, exploración).
 * Autor: Ing. Heri Espinosa
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { resolveLocale } from '../../../common/i18n/locale';
import { buildPageMetadata } from '../../../common/seo/metadata';
import { milestonesByStatus, ROADMAP_STATUSES, type RoadmapStatus } from '../../../core/roadmap';
import { KeyEdge } from '../../../components/atoms/KeyEdge';
import { type BadgeTone, StatusBadge } from '../../../components/atoms/StatusBadge';
import { SectionHeading } from '../../../components/molecules/SectionHeading';

const STATUS_TONE: Record<RoadmapStatus, BadgeTone> = {
  shipped: 'success',
  building: 'info',
  next: 'warning',
  exploring: 'neutral',
};

export async function generateMetadata({ params }: PageProps<'/[locale]/roadmap'>): Promise<Metadata> {
  return buildPageMetadata(await resolveLocale(params), 'roadmap');
}

export default async function RoadmapPage({ params }: PageProps<'/[locale]/roadmap'>) {
  await resolveLocale(params);
  const t = await getTranslations('Roadmap');

  return (
    <>
      <div className="tkp-container py-16 sm:py-20">
        <SectionHeading level="h1" eyebrow={t('header.eyebrow')} title={t('header.title')} lead={t('header.lead')} />
      </div>

      <KeyEdge />
      <div className="bg-panel">
        <div className="tkp-container grid gap-10 py-16 md:grid-cols-2 xl:grid-cols-4">
          {ROADMAP_STATUSES.map((status) => (
            <section key={status} aria-labelledby={`roadmap-${status}`}>
              <h2 id={`roadmap-${status}`} className="flex items-center gap-3">
                <StatusBadge tone={STATUS_TONE[status]}>{t(`statuses.${status}.label`)}</StatusBadge>
              </h2>
              <p className="mt-2 text-sm text-muted">{t(`statuses.${status}.description`)}</p>
              <ol className="mt-6 flex flex-col gap-4">
                {milestonesByStatus(status).map((milestone) => (
                  <li key={milestone.id} className="rounded-md border border-line bg-surface p-4">
                    <h3 className="font-display font-semibold text-ink">{t(`items.${milestone.id}.title`)}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-muted">{t(`items.${milestone.id}.body`)}</p>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      </div>
    </>
  );
}
