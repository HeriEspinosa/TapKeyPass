/**
 * Organismo: cabecera de la consola con marca, persona que tiene la sesión, idioma y «Cerrar sesión».
 * Autor: Ing. Heri Espinosa
 *
 * Muestra el correo solo si el proveedor lo verificó; si no, la referencia seudónima (la misma
 * que aparece en la auditoría). «Cerrar sesión» es un formulario POST (no un enlace): así ningún
 * otro sitio puede cerrarla con una simple imagen o enlace.
 */
import type { ConsoleIdentity } from '@tapkeypass/shared-types';
import { useLocale, useTranslations } from 'next-intl';
import { BrandMark } from '../atoms/BrandMark';
import { LocaleSwitcher } from '../molecules/LocaleSwitcher';

interface ConsoleHeaderProps {
  readonly identity: ConsoleIdentity | null;
}

export function ConsoleHeader({ identity }: ConsoleHeaderProps) {
  const t = useTranslations('Common');
  const locale = useLocale();
  const who = identity ? (identity.email ?? t('pseudonym', { ref: identity.ref.slice(0, 8) })) : null;

  return (
    <header className="border-b border-line bg-panel">
      <div className="tkp-container flex flex-wrap items-center justify-between gap-4 py-3">
        <a href={`/${locale}`} className="flex items-center gap-3 rounded-md text-ink no-underline">
          <BrandMark className="size-9" />
          <span className="font-display text-lg font-bold">
            {t('product')} <span className="font-sans font-semibold text-muted">· {t('consoleName')}</span>
          </span>
        </a>
        <div className="flex flex-wrap items-center gap-3">
          {who ? <span className="text-sm text-muted">{t('signedInAs', { who })}</span> : null}
          <LocaleSwitcher />
          {identity ? (
            <form action="/api/auth/logout" method="post">
              <input type="hidden" name="locale" value={locale} />
              <button
                type="submit"
                className="min-h-11 rounded-md border border-line px-4 text-sm font-semibold text-ink hover:bg-panel-elevated"
              >
                {t('signOut')}
              </button>
            </form>
          ) : null}
        </div>
      </div>
    </header>
  );
}
