/**
 * Sección «Auditoría»: verificación independiente, puntos de control y eventos.
 * Autor: Ing. Heri Espinosa
 *
 * En cada carga, el servidor de la consola descarga la cadena COMPLETA del relay y la recalcula
 * con el algoritmo compartido (`buildAuditReport`); no usa el `/verify` del propio relay.
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { resolveLocale } from '../../../../../common/i18n/locale';
import { AuditEventsTable } from '../../../../../components/organisms/AuditEventsTable';
import { AuditTools } from '../../../../../components/organisms/AuditTools';
import { buildAuditReport } from '../../../../../core/audit-report';
import { fetchAllAuditEvents, redirectIfSessionLost, relayApi, requireOrgAccess } from '../../../../../infrastructure/console-server';

export async function generateMetadata({ params }: PageProps<'/[locale]/orgs/[orgId]/audit'>): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: (await getTranslations({ locale, namespace: 'Audit' }))('title') };
}

export default async function AuditPage({ params }: PageProps<'/[locale]/orgs/[orgId]/audit'>) {
  const { orgId } = await params;
  const locale = await resolveLocale(params);
  const { token } = await requireOrgAccess(locale, orgId);
  const t = await getTranslations('Audit');
  const events = await fetchAllAuditEvents(relayApi(), token, orgId).catch((error: unknown) => {
    redirectIfSessionLost(error, locale);
    throw error;
  });
  const report = buildAuditReport(orgId, events);

  return (
    <>
      <div>
        <h1 className="font-display text-3xl font-bold">{t('title')}</h1>
        <p className="mt-2 max-w-3xl text-muted">{t('lead')}</p>
      </div>
      <AuditTools orgId={orgId} report={report} />
      <section aria-labelledby="events-title" className="flex flex-col gap-3">
        <h2 id="events-title" className="font-display text-xl font-bold">
          {t('tableTitle')}
        </h2>
        <AuditEventsTable events={events} />
      </section>
    </>
  );
}
