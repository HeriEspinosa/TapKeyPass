/**
 * 404 dentro de un idioma (`/es/lo-que-sea`), con cabecera y pie del sitio.
 * Autor: Ing. Heri Espinosa
 */
import { useTranslations } from 'next-intl';
import { ButtonLink } from '../../components/atoms/ButtonLink';
import { Eyebrow } from '../../components/atoms/Eyebrow';

export default function LocaleNotFound() {
  const t = useTranslations('NotFound');

  return (
    <div className="tkp-container flex max-w-xl flex-col items-start py-24">
      <Eyebrow>404</Eyebrow>
      <h1 className="mt-4 font-display text-4xl font-bold tracking-tight text-ink">{t('title')}</h1>
      <p className="mt-4 text-lg leading-relaxed text-muted">{t('body')}</p>
      <ButtonLink href="/" className="mt-8">
        {t('home')}
      </ButtonLink>
    </div>
  );
}
