/**
 * Layout de una organización: cabecera, nombre, rol de consola, aviso de solo lectura y secciones.
 * Autor: Ing. Heri Espinosa
 *
 * `requireOrgAccess` comprueba con el relay que la persona tiene acceso HOY a esta organización
 * (si no, 404 sin revelar si existe). La página hija repite la consulta sin coste extra: la sesión
 * se pide una sola vez por petición.
 */
import { getTranslations } from 'next-intl/server';
import { resolveLocale } from '../../../../common/i18n/locale';
import { Link } from '../../../../common/i18n/navigation';
import { RoleChip } from '../../../../components/atoms/RoleChip';
import { ConsoleHeader } from '../../../../components/organisms/ConsoleHeader';
import { OrgNav } from '../../../../components/organisms/OrgNav';
import { requireOrgAccess } from '../../../../infrastructure/console-server';

export default async function OrgLayout({ children, params }: LayoutProps<'/[locale]/orgs/[orgId]'>) {
  const { orgId } = await params;
  const locale = await resolveLocale(params);
  const { view, access, capabilities } = await requireOrgAccess(locale, orgId);
  const tNav = await getTranslations('Nav');
  const tCommon = await getTranslations('Common');

  return (
    <>
      <ConsoleHeader identity={view.identity} />
      <div className="tkp-container flex flex-1 flex-col gap-6 py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <p className="font-display text-2xl font-bold">{access.organization.name}</p>
            <RoleChip role={access.role} />
          </div>
          {view.organizations.length > 1 ? (
            <Link href="/" className="font-semibold text-brand-ink underline underline-offset-4">
              {tNav('allOrgs')}
            </Link>
          ) : null}
        </div>
        {!capabilities.canWrite ? (
          <p className="rounded-md border border-line bg-info-soft px-4 py-3 text-info-ink">{tCommon('readOnlyNotice')}</p>
        ) : null}
        <OrgNav orgId={orgId} />
        <main id="main-content" tabIndex={-1} className="flex flex-col gap-6 outline-none">
          {children}
        </main>
      </div>
    </>
  );
}
