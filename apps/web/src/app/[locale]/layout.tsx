/**
 * Layout por idioma: documento HTML, fuentes de la marca, metadatos comunes, cabecera, pie y
 * registro del service worker.
 * Autor: Ing. Heri Espinosa
 *
 * Proceso de cada página estática:
 * 1. `resolveLocale` valida el idioma de la URL y lo fija para el render.
 * 2. Se cargan solo los textos que usan los componentes de cliente (Common y Nav) para que el
 *    HTML no arrastre todo el diccionario.
 * 3. `SerwistProvider` registra `/serwist/sw.js` (desactivado en desarrollo).
 *
 * `reloadOnOnline={false}`: Chrome puede emitir un evento `online` espurio mientras empieza una
 * navegación sin red; con la recarga automática, Serwist recargaba la página anterior y cancelaba
 * la navegación del usuario, que nunca llegaba a la página «sin conexión». Un sitio estático no
 * necesita recargarse al volver la conexión (lo cubre `e2e/web-site.spec.ts`).
 */
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/space-grotesk/latin-600.css';
import '@fontsource/space-grotesk/latin-700.css';
import '../../common/theme/globals.css';

import { SerwistProvider } from '@serwist/turbopack/react';
import { THEME } from '@tapkeypass/design-tokens';
import type { Metadata, Viewport } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import { siteConfig } from '../../common/config/site';
import { localeStaticParams, resolveLocale } from '../../common/i18n/locale';
import { SiteFooter } from '../../components/organisms/SiteFooter';
import { SiteHeader } from '../../components/organisms/SiteHeader';

export const generateStaticParams = localeStaticParams;

export async function generateMetadata({ params }: LayoutProps<'/[locale]'>): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'Meta' });
  return {
    metadataBase: new URL(siteConfig.url),
    title: { default: t('siteName'), template: t('titleTemplate') },
    applicationName: t('siteName'),
    authors: [{ name: 'Ing. Heri Espinosa' }],
    creator: 'Ing. Heri Espinosa',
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
  const messages = await getMessages();
  const t = await getTranslations('Common');
  const clientMessages = { Common: messages.Common, Nav: messages.Nav };

  return (
    <html lang={locale}>
      <body className="flex min-h-dvh flex-col bg-surface font-sans text-ink antialiased">
        <NextIntlClientProvider locale={locale} messages={clientMessages}>
          <SerwistProvider
            swUrl="/serwist/sw.js"
            disable={process.env.NODE_ENV === 'development'}
            reloadOnOnline={false}
          >
            <a
              href="#main-content"
              className="sr-only rounded-md bg-brand px-4 py-2 font-semibold text-on-brand focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50"
            >
              {t('skipToContent')}
            </a>
            <SiteHeader />
            <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
              {children}
            </main>
            <SiteFooter />
          </SerwistProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
