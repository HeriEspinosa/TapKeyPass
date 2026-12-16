'use client';

/**
 * Molécula (cliente): enlaces de la navegación principal con `aria-current="page"` en la
 * página activa. La comparten la cabecera de escritorio y el menú móvil.
 * Autor: Ing. Heri Espinosa
 */
import { useTranslations } from 'next-intl';
import { Link, usePathname } from '../../common/i18n/navigation';
import { pagesByPlacement } from '../../core/site-pages';

interface NavLinksProps {
  readonly orientation: 'horizontal' | 'vertical';
  readonly onNavigate?: () => void;
}

export function NavLinks({ orientation, onNavigate }: NavLinksProps) {
  const pathname = usePathname();
  const t = useTranslations('Nav');
  const listClass = orientation === 'horizontal' ? 'flex items-center gap-1' : 'flex flex-col gap-1';

  return (
    <ul className={listClass}>
      {pagesByPlacement('primary').map((page) => {
        const current = pathname === page.path;
        return (
          <li key={page.id}>
            <Link
              href={page.path}
              onClick={onNavigate}
              aria-current={current ? 'page' : undefined}
              className={`inline-flex min-h-11 w-full items-center rounded-md px-3 text-sm font-semibold transition-colors hover:text-brand-ink ${
                current ? 'text-brand-ink underline decoration-2 underline-offset-8' : 'text-ink'
              }`}
            >
              {t(page.id)}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
