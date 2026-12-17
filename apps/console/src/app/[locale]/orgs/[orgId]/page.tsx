/**
 * `/orgs/:orgId` lleva a la primera sección (miembros).
 * Autor: Ing. Heri Espinosa
 */
import { redirect } from 'next/navigation';
import { resolveLocale } from '../../../../common/i18n/locale';

export default async function OrgIndexPage({ params }: PageProps<'/[locale]/orgs/[orgId]'>) {
  const { orgId } = await params;
  const locale = await resolveLocale(params);
  redirect(`/${locale}/orgs/${orgId}/members`);
}
