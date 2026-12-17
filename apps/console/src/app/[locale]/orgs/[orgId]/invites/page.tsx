/**
 * Sección «Invitaciones» de una organización.
 * Autor: Ing. Heri Espinosa
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { resolveLocale } from '../../../../../common/i18n/locale';
import { InvitesPanel } from '../../../../../components/organisms/InvitesPanel';
import { redirectIfSessionLost, relayApi, requireOrgAccess } from '../../../../../infrastructure/console-server';

export async function generateMetadata({ params }: PageProps<'/[locale]/orgs/[orgId]/invites'>): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: (await getTranslations({ locale, namespace: 'Invites' }))('title') };
}

export default async function InvitesPage({ params }: PageProps<'/[locale]/orgs/[orgId]/invites'>) {
  const { orgId } = await params;
  const locale = await resolveLocale(params);
  const { token, capabilities } = await requireOrgAccess(locale, orgId);
  const t = await getTranslations('Invites');
  const invites = await relayApi()
    .listInvites(token, orgId)
    .catch((error: unknown) => {
      redirectIfSessionLost(error, locale);
      throw error;
    });

  return (
    <>
      <div>
        <h1 className="font-display text-3xl font-bold">{t('title')}</h1>
        <p className="mt-2 max-w-3xl text-muted">{t('lead')}</p>
      </div>
      <InvitesPanel orgId={orgId} invites={invites} capabilities={capabilities} />
    </>
  );
}
