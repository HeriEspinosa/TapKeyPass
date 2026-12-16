'use client';

/**
 * Molécula (cliente): enlace a la misma página en el otro idioma.
 * Autor: Ing. Heri Espinosa
 *
 * Es un enlace, no un desplegable: con dos idiomas basta un clic, funciona sin JavaScript tras
 * el render estático y no necesita cookies. El nombre accesible incluye el texto visible
 * (criterio WCAG 2.5.3 «etiqueta en el nombre»).
 */
import { Languages } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Link, usePathname } from '../../common/i18n/navigation';
import { routing } from '../../common/i18n/routing';

export function LocaleSwitcher({ className = '' }: { readonly className?: string }) {
  const locale = useLocale();
  const pathname = usePathname();
  const t = useTranslations('Common');
  const target = routing.locales.find((candidate) => candidate !== locale) ?? routing.defaultLocale;

  return (
    <Link
      href={pathname}
      locale={target}
      hrefLang={target}
      aria-label={`${t('languageSwitcher')}: ${t('otherLanguageName')}`}
      className={`inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-semibold text-ink hover:text-brand-ink ${className}`}
    >
      <Languages aria-hidden="true" className="size-4" strokeWidth={1.75} />
      <span lang={target}>{t('otherLanguageName')}</span>
    </Link>
  );
}
