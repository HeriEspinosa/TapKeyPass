/**
 * Inicio de la consola: organizaciones a las que la persona tiene acceso hoy.
 * Autor: Ing. Heri Espinosa
 *
 * Con una sola organización, lleva directamente a sus miembros. Sin sesión, a «Entrar».
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { resolveLocale } from '../../common/i18n/locale';
import { Link } from '../../common/i18n/navigation';
import { RoleChip } from '../../components/atoms/RoleChip';
import { ConsoleHeader } from '../../components/organisms/ConsoleHeader';
import { requireSession } from '../../infrastructure/console-server';

export async function generateMetadata({ params }: PageProps<'/[locale]'>): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'Orgs' });
  return { title: t('title') };
}

export default async function HomePage({ params }: PageProps<'/[locale]'>) {
  const locale = await resolveLocale(params);
  const { view } = await requireSession(locale);
  const [only] = view.organizations;
  if (view.organizations.length === 1 && only) {
    redirect(`/${locale}/orgs/${only.organization.orgId}/members`);
  }
  const t = await getTranslations('Orgs');
  const tPlans = await getTranslations('Common.plans');

  return (
    <>
      <ConsoleHeader identity={view.identity} />
      <main id="main-content" tabIndex={-1} className="tkp-container flex-1 py-12 outline-none">
        <h1 className="font-display text-3xl font-bold">{t('title')}</h1>
        {view.organizations.length === 0 ? (
          <p className="mt-4 text-muted">{t('empty')}</p>
        ) : (
          <>
            <p className="mt-2 text-muted">{t('lead')}</p>
            <ul className="mt-6 grid gap-4 sm:grid-cols-2">
              {view.organizations.map(({ organization, role }) => (
                <li key={organization.orgId} className="rounded-lg border border-line bg-panel p-5">
                  <h2 className="font-display text-xl font-bold">{organization.name}</h2>
                  <p className="mt-1 text-sm text-muted">{t('plan', { plan: tPlans(organization.plan) })}</p>
                  <div className="mt-3">
                    <RoleChip role={role} />
                  </div>
                  <Link
                    href={`/orgs/${organization.orgId}/members`}
                    className="mt-4 inline-flex min-h-11 items-center font-semibold text-brand-ink underline underline-offset-4"
                  >
                    {t('open', { name: organization.name })}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </main>
    </>
  );
}
