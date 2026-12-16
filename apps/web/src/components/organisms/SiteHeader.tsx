/**
 * Organismo: cabecera fija con el logotipo, la navegación principal, el cambio de idioma y la
 * llamada a la acción. En pantallas estrechas la navegación pasa al menú móvil.
 * Autor: Ing. Heri Espinosa
 */
import { useTranslations } from 'next-intl';
import { Link } from '../../common/i18n/navigation';
import { BrandMark } from '../atoms/BrandMark';
import { ButtonLink } from '../atoms/ButtonLink';
import { LocaleSwitcher } from '../molecules/LocaleSwitcher';
import { NavLinks } from '../molecules/NavLinks';
import { MobileNav } from './MobileNav';

export function SiteHeader() {
  const t = useTranslations('Common');
  const tNav = useTranslations('Nav');
  const tMeta = useTranslations('Meta');

  return (
    <header className="tkp-no-print sticky top-0 z-40 border-b border-line bg-surface/95 backdrop-blur">
      <div className="tkp-container relative flex h-16 items-center justify-between gap-4">
        <Link href="/" aria-label={t('home')} className="flex min-h-11 items-center gap-2 rounded-md">
          <BrandMark className="size-8" />
          <span className="font-display text-lg font-bold tracking-tight text-ink">{tMeta('siteName')}</span>
        </Link>
        <nav aria-label={t('mainNavigation')} className="hidden lg:block">
          <NavLinks orientation="horizontal" />
        </nav>
        <div className="hidden items-center gap-2 lg:flex">
          <LocaleSwitcher />
          <ButtonLink href="/download">{tNav('cta')}</ButtonLink>
        </div>
        <MobileNav />
      </div>
    </header>
  );
}
