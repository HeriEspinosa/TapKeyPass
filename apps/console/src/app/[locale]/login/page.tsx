/**
 * Página «Entrar»: un único botón que lleva al inicio de sesión de la organización (OIDC).
 * Autor: Ing. Heri Espinosa
 *
 * Muestra, si viene en la URL, el motivo de la vuelta: sin acceso, fallo, sesión caducada,
 * proveedor no disponible o sesión cerrada. Solo se aceptan esos valores (lista cerrada).
 */
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { z } from 'zod';
import { resolveLocale } from '../../../common/i18n/locale';
import { ConsoleHeader } from '../../../components/organisms/ConsoleHeader';

const LoginErrorSchema = z.enum(['denied', 'failed', 'expired', 'unavailable']);

export async function generateMetadata({ params }: PageProps<'/[locale]/login'>): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'Login' });
  return { title: t('title') };
}

export default async function LoginPage({ params, searchParams }: PageProps<'/[locale]/login'>) {
  const locale = await resolveLocale(params);
  const t = await getTranslations('Login');
  const query = await searchParams;
  const error = LoginErrorSchema.safeParse(query['error']);
  const signedOut = query['signedOut'] === '1';

  return (
    <>
      <ConsoleHeader identity={null} />
      <main id="main-content" tabIndex={-1} className="tkp-container flex flex-1 flex-col items-start py-16 outline-none">
        <div className="max-w-xl">
          <h1 className="font-display text-4xl font-bold tracking-tight">{t('title')}</h1>
          <p className="mt-4 text-lg leading-relaxed text-muted">{t('lead')}</p>
          {error.success ? (
            <Alert severity="error" className="mt-6" role="alert">
              {t(`errors.${error.data}`)}
            </Alert>
          ) : null}
          {signedOut ? (
            <Alert severity="success" className="mt-6">
              {t('signedOut')}
            </Alert>
          ) : null}
          <Button component="a" href={`/api/auth/login?locale=${locale}`} variant="contained" size="large" className="mt-8 min-h-12">
            {t('button')}
          </Button>
          <p className="mt-6 text-sm leading-relaxed text-muted">{t('howItWorks')}</p>
        </div>
      </main>
    </>
  );
}
