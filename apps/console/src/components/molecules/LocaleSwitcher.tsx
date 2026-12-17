'use client';
/**
 * Molécula: enlace a la misma página en el otro idioma (es ↔ en).
 * Autor: Ing. Heri Espinosa
 */
import { useLocale, useTranslations } from 'next-intl';
import { Link, usePathname } from '../../common/i18n/navigation';

export function LocaleSwitcher() {
  const t = useTranslations('Common');
  const locale = useLocale();
  const pathname = usePathname();
  const other = locale === 'es' ? 'en' : 'es';
  return (
    <Link
      href={pathname}
      locale={other}
      lang={other}
      hrefLang={other}
      aria-label={`${t('languageSwitcher')}: ${t('otherLanguageName')}`}
      className="rounded-md px-2 py-1 text-sm font-semibold text-brand-ink underline-offset-4 hover:underline"
    >
      {t('otherLanguageName')}
    </Link>
  );
}
