/**
 * «Empresas y agencias»: espacios por cliente, roles, relay propio y lo planificado.
 * Autor: Ing. Heri Espinosa
 */
import { ClipboardList, Layers, type LucideIcon, Route, Server, Users } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { siteConfig } from '../../../common/config/site';
import { resolveLocale } from '../../../common/i18n/locale';
import { buildPageMetadata } from '../../../common/seo/metadata';
import { BUSINESS_POINT_IDS, BUSINESS_POINT_STATUS, type BusinessPointId } from '../../../core/features';
import { ButtonLink } from '../../../components/atoms/ButtonLink';
import { CodeLine } from '../../../components/atoms/CodeLine';
import { KeyEdge } from '../../../components/atoms/KeyEdge';
import { StatusBadge } from '../../../components/atoms/StatusBadge';
import { FeatureTile } from '../../../components/molecules/FeatureTile';
import { SectionHeading } from '../../../components/molecules/SectionHeading';

const ICONS: Record<BusinessPointId, LucideIcon> = {
  clientWorkspaces: Layers,
  roles: Users,
  selfHosted: Server,
  policies: Route,
  audit: ClipboardList,
};

export async function generateMetadata({ params }: PageProps<'/[locale]/business'>): Promise<Metadata> {
  return buildPageMetadata(await resolveLocale(params), 'business');
}

export default async function BusinessPage({ params }: PageProps<'/[locale]/business'>) {
  await resolveLocale(params);
  const t = await getTranslations('Business');

  return (
    <>
      <div className="tkp-container py-16 sm:py-20">
        <SectionHeading level="h1" eyebrow={t('header.eyebrow')} title={t('header.title')} lead={t('header.lead')} />
      </div>

      <section aria-labelledby="points-title">
        <h2 id="points-title" className="sr-only">
          {t('header.eyebrow')}
        </h2>
        <KeyEdge />
        <div className="bg-panel">
          <ul className="tkp-container grid gap-5 py-16 md:grid-cols-2 lg:grid-cols-3">
            {BUSINESS_POINT_IDS.map((id) => {
              const status = BUSINESS_POINT_STATUS[id];
              return (
                <li key={id}>
                  <FeatureTile
                    icon={ICONS[id]}
                    title={t(`points.${id}.title`)}
                    body={t(`points.${id}.body`)}
                    aside={
                      <StatusBadge tone={status === 'available' ? 'success' : 'warning'}>
                        {t(`status.${status}`)}
                      </StatusBadge>
                    }
                  />
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section aria-labelledby="self-host-title" className="tkp-container grid gap-10 py-16 sm:py-20 lg:grid-cols-2">
        <div>
          <SectionHeading id="self-host-title" title={t('selfHost.title')} lead={t('selfHost.body')} />
          <div className="mt-6 max-w-md">
            <CodeLine>docker compose up -d</CodeLine>
          </div>
        </div>
        <div className="rounded-lg border border-line bg-panel p-8">
          <h2 className="font-display text-2xl font-bold text-ink">{t('contact.title')}</h2>
          {siteConfig.contactEmail ? (
            <p className="mt-3 leading-relaxed text-muted">
              {t('contact.withEmail')}{' '}
              <a
                href={`mailto:${siteConfig.contactEmail}`}
                className="font-semibold break-all text-brand-ink underline underline-offset-4"
              >
                {siteConfig.contactEmail}
              </a>
            </p>
          ) : (
            <p className="mt-3 leading-relaxed text-muted">{t('contact.withoutEmail')}</p>
          )}
          <ButtonLink href="/roadmap" variant="secondary" className="mt-6">
            {t('contact.roadmapCta')}
          </ButtonLink>
        </div>
      </section>
    </>
  );
}
