/**
 * 404 dentro de un idioma (organización inexistente o sin acceso: mismo mensaje, sin pistas).
 * Autor: Ing. Heri Espinosa
 */
import { useTranslations } from 'next-intl';
import { Link } from '../../common/i18n/navigation';

export default function LocaleNotFound() {
  const t = useTranslations('NotFound');
  return (
    <main id="main-content" className="tkp-container flex max-w-xl flex-col items-start py-24">
      <h1 className="font-display text-4xl font-bold tracking-tight">{t('title')}</h1>
      <p className="mt-4 text-lg leading-relaxed text-muted">{t('body')}</p>
      <Link href="/" className="mt-8 font-semibold text-brand-ink underline underline-offset-4">
        {t('home')}
      </Link>
    </main>
  );
}
