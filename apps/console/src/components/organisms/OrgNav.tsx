'use client';
/**
 * Organismo: navegación entre las secciones de una organización (miembros, invitaciones, auditoría).
 * Autor: Ing. Heri Espinosa
 *
 * Son enlaces a páginas (no pestañas ARIA): cada sección tiene su URL. La actual se marca con
 * `aria-current="page"` además del estilo, para lectores de pantalla.
 */
import { useTranslations } from 'next-intl';
import { Link, usePathname } from '../../common/i18n/navigation';

const SECTIONS = ['members', 'invites', 'audit'] as const;

export function OrgNav({ orgId }: { readonly orgId: string }) {
  const t = useTranslations('Nav');
  const pathname = usePathname();

  return (
    <nav aria-label={t('label')} className="border-b border-line">
      <ul className="flex flex-wrap gap-1">
        {SECTIONS.map((section) => {
          const href = `/orgs/${orgId}/${section}`;
          const current = pathname === href;
          return (
            <li key={section}>
              <Link
                href={href}
                aria-current={current ? 'page' : undefined}
                className={`inline-flex min-h-11 items-center border-b-4 px-4 font-semibold ${
                  current ? 'border-brand text-ink' : 'border-transparent text-muted hover:text-ink'
                }`}
              >
                {t(section)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
