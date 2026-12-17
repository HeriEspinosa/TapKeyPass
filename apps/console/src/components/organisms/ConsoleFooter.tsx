/**
 * Organismo: pie de la consola con la licencia y el enlace al código fuente.
 * Autor: Ing. Heri Espinosa
 *
 * La AGPL (sección 13) pide que quien use una versión modificada de un servicio en red pueda
 * obtener su código. El enlace sale de `CONSOLE_SOURCE_URL` (por defecto, el repositorio oficial).
 */
import { PROJECT } from '@tapkeypass/shared-types';
import { useTranslations } from 'next-intl';

export function ConsoleFooter({ sourceUrl }: { readonly sourceUrl: string }) {
  const t = useTranslations('Common');
  return (
    <footer className="mt-auto border-t border-line bg-panel">
      <div className="tkp-container flex flex-wrap items-center justify-between gap-3 py-4 text-sm text-muted">
        <p>{t('license')}</p>
        <p className="flex flex-wrap gap-4">
          <a href={PROJECT.LICENSE_URL} rel="noopener noreferrer" className="font-semibold text-brand-ink underline underline-offset-4">
            {t('licenseName')}
          </a>
          <a href={sourceUrl} rel="noopener noreferrer" className="font-semibold text-brand-ink underline underline-offset-4">
            {t('sourceCode')}
          </a>
        </p>
      </div>
    </footer>
  );
}
