/**
 * Organismo: pie de página con todas las páginas agrupadas, enlaces opcionales (código fuente y
 * contacto, solo si están configurados) y la firma del autor.
 * Autor: Ing. Heri Espinosa
 */
import { useTranslations } from 'next-intl';
import { siteConfig } from '../../common/config/site';
import { Link } from '../../common/i18n/navigation';
import { pagesByPlacement, type SitePage } from '../../core/site-pages';
import { BrandMark } from '../atoms/BrandMark';

interface ExternalLink {
  readonly href: string;
  readonly label: string;
}

const LINK_CLASS = 'inline-flex min-h-11 items-center text-sm text-muted hover:text-brand-ink sm:min-h-0 sm:py-1';

export function SiteFooter() {
  const t = useTranslations('Footer');
  const tNav = useTranslations('Nav');
  const tCommon = useTranslations('Common');

  const resourceLinks: ExternalLink[] = [];
  if (siteConfig.sourceUrl) {
    resourceLinks.push({ href: siteConfig.sourceUrl, label: t('sourceCode') });
  }
  if (siteConfig.contactEmail) {
    resourceLinks.push({ href: `mailto:${siteConfig.contactEmail}`, label: t('contact') });
  }

  const groups: { title: string; pages: readonly SitePage[]; external?: ExternalLink[] }[] = [
    { title: t('product'), pages: [...pagesByPlacement('primary'), ...pagesByPlacement('footer-product')] },
    { title: t('company'), pages: pagesByPlacement('footer-company'), external: resourceLinks },
    { title: t('legal'), pages: pagesByPlacement('footer-legal') },
  ];

  return (
    <footer className="tkp-no-print border-t border-line bg-panel">
      <div className="tkp-container grid gap-10 py-12 md:grid-cols-[1.2fr_2fr]">
        <div>
          <div className="flex items-center gap-2">
            <BrandMark className="size-8" />
            <span className="font-display text-lg font-bold text-ink">TapKeyPass</span>
          </div>
          <p className="mt-3 font-display text-ink">{t('tagline')}</p>
          <p className="mt-6 text-sm text-muted">{t('signature')}</p>
        </div>
        <nav aria-label={tCommon('footerNavigation')} className="grid gap-8 sm:grid-cols-3">
          {groups.map((group) => (
            <div key={group.title}>
              <h2 className="font-mono text-xs font-medium uppercase tracking-wider text-ink">{group.title}</h2>
              <ul className="mt-3 flex flex-col">
                {group.pages.map((page) => (
                  <li key={page.id}>
                    <Link href={page.path} className={LINK_CLASS}>
                      {tNav(page.id)}
                    </Link>
                  </li>
                ))}
                {group.external?.map((link) => (
                  <li key={link.href}>
                    <a href={link.href} rel="noopener noreferrer" className={LINK_CLASS}>
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
    </footer>
  );
}
