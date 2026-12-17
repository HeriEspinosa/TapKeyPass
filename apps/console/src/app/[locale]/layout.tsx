/**
 * Layout por idioma de la consola: documento HTML, fuentes de la marca, caché de Emotion con el
 * `nonce` de la CSP, tema de MUI y textos.
 * Autor: Ing. Heri Espinosa
 *
 * Proceso de cada petición (todas son dinámicas: hay sesión y CSP por petición):
 * 1. `resolveLocale` valida el idioma de la URL.
 * 2. Se lee el `nonce` que generó `src/proxy.ts` y se entrega a Emotion: los `<style>` de MUI
 *    llevan ese nonce y la CSP estricta los acepta; cualquier otro estilo inyectado, no.
 * 3. `enableCssLayer`: los estilos de MUI van en la capa `mui` (ver `globals.css`).
 * La consola no se indexa en buscadores (`robots: noindex`).
 */
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/space-grotesk/latin-600.css';
import '@fontsource/space-grotesk/latin-700.css';
import '../../common/theme/globals.css';

import { AppRouterCacheProvider } from '@mui/material-nextjs/v16-appRouter';
import { THEME } from '@tapkeypass/design-tokens';
import type { Metadata, Viewport } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import { headers } from 'next/headers';
import { resolveLocale } from '../../common/i18n/locale';
import { NONCE_HEADER } from '../../common/security/csp';
import { consoleConfig } from '../../common/config/console-config';
import { ConsoleFooter } from '../../components/organisms/ConsoleFooter';
import { MuiProvider } from '../../components/providers/MuiProvider';

export async function generateMetadata({ params }: LayoutProps<'/[locale]'>): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'Meta' });
  return {
    title: { default: t('title'), template: t('titleTemplate') },
    description: t('description'),
    applicationName: t('title'),
    authors: [{ name: 'Ing. Heri Espinosa' }],
    robots: { index: false, follow: false },
    formatDetection: { telephone: false, email: false, address: false },
  };
}

export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: THEME.color.light.surface },
    { media: '(prefers-color-scheme: dark)', color: THEME.color.dark.surface },
  ],
};

export default async function LocaleLayout({ children, params }: LayoutProps<'/[locale]'>) {
  const locale = await resolveLocale(params);
  const nonce = (await headers()).get(NONCE_HEADER) ?? undefined;
  const messages = await getMessages();
  const t = await getTranslations('Common');

  return (
    <html lang={locale}>
      <body className="flex min-h-dvh flex-col bg-surface font-sans text-ink antialiased">
        <AppRouterCacheProvider options={{ key: 'mui', nonce, enableCssLayer: true }}>
          <MuiProvider>
            <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
              <a
                href="#main-content"
                className="sr-only rounded-md bg-brand px-4 py-2 font-semibold text-on-brand focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50"
              >
                {t('skipToContent')}
              </a>
              {children}
              <ConsoleFooter sourceUrl={consoleConfig().sourceUrl} />
            </NextIntlClientProvider>
          </MuiProvider>
        </AppRouterCacheProvider>
      </body>
    </html>
  );
}
