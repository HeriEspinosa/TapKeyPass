'use client';
/**
 * Error inesperado al cargar una página (relay caído, respuesta inválida…). Nunca muestra el
 * detalle técnico: solo un mensaje y «Reintentar».
 * Autor: Ing. Heri Espinosa
 */
import Button from '@mui/material/Button';
import { useTranslations } from 'next-intl';

export default function LocaleError({ reset }: { readonly error: Error; readonly reset: () => void }) {
  const t = useTranslations('Errors');
  return (
    <main id="main-content" className="tkp-container flex max-w-xl flex-col items-start py-24">
      <h1 className="font-display text-3xl font-bold">{t('pageTitle')}</h1>
      <p className="mt-4 text-muted">{t('relayUnavailable')}</p>
      <Button variant="contained" className="mt-6" onClick={reset}>
        {t('retry')}
      </Button>
    </main>
  );
}
