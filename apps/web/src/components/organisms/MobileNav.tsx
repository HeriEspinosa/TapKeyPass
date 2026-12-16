'use client';

/**
 * Organismo (cliente): menú de navegación para pantallas estrechas.
 * Autor: Ing. Heri Espinosa
 *
 * Patrón «disclosure» accesible:
 * - El botón anuncia su estado con `aria-expanded` y apunta al panel con `aria-controls`.
 * - `Escape` cierra el panel y devuelve el foco al botón.
 * - Elegir un enlace cierra el panel.
 */
import { Menu, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type KeyboardEvent, useCallback, useId, useRef, useState } from 'react';
import { ButtonLink } from '../atoms/ButtonLink';
import { LocaleSwitcher } from '../molecules/LocaleSwitcher';
import { NavLinks } from '../molecules/NavLinks';

export function MobileNav() {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const t = useTranslations('Common');
  const tNav = useTranslations('Nav');

  const close = useCallback(() => setOpen(false), []);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && open) {
      setOpen(false);
      buttonRef.current?.focus();
    }
  };

  return (
    <div className="lg:hidden" onKeyDown={handleKeyDown}>
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex size-11 items-center justify-center rounded-md text-ink hover:text-brand-ink"
      >
        {open ? (
          <X aria-hidden="true" className="size-6" strokeWidth={1.75} />
        ) : (
          <Menu aria-hidden="true" className="size-6" strokeWidth={1.75} />
        )}
        <span className="sr-only">{open ? t('closeMenu') : t('openMenu')}</span>
      </button>
      <div
        id={panelId}
        hidden={!open}
        className="absolute inset-x-0 top-full border-b border-line bg-surface px-5 pt-2 pb-6 shadow-lg"
      >
        <nav aria-label={t('mainNavigation')}>
          <NavLinks orientation="vertical" onNavigate={close} />
        </nav>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <LocaleSwitcher />
          <ButtonLink href="/download">{tNav('cta')}</ButtonLink>
        </div>
      </div>
    </div>
  );
}
