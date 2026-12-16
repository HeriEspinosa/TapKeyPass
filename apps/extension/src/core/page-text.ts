/**
 * Textos que TapKeyPass dibuja DENTRO de la página visitada (Content Script), en español e inglés.
 * Autor: Ing. Heri Espinosa
 *
 * El Content Script no carga i18next (se inyecta en cada página y debe ser pequeño): usa este
 * diccionario mínimo y el idioma del navegador. Si el idioma empieza por `es` se usa español;
 * en cualquier otro caso, inglés.
 */

const TEXTS = {
  es: {
    badgeUsername: 'TapKeyPass · Usuario / Correo',
    badgePassword: 'TapKeyPass · Contraseña',
    badgeConfirm: 'TapKeyPass · Confirmar contraseña',
    badgeOtp: 'TapKeyPass · Código 2FA',
    fieldButton: 'Rellenar con TapKeyPass desde el teléfono',
    saveTitle: '¿Guardar este acceso en TapKeyPass?',
    saveBody: '{user} en {host}. Se guardará cifrado en tu teléfono, que te pedirá confirmar.',
    saveBodyNoUser: 'Acceso a {host}. Se guardará cifrado en tu teléfono, que te pedirá confirmar.',
    saveAccept: 'Guardar en el teléfono',
    saveDismiss: 'Ahora no',
    saveSent: 'Enviado. Confírmalo en tu teléfono.',
    saveQueued: 'Se enviará en cuanto el teléfono se conecte.',
  },
  en: {
    badgeUsername: 'TapKeyPass · Username / Email',
    badgePassword: 'TapKeyPass · Password',
    badgeConfirm: 'TapKeyPass · Confirm password',
    badgeOtp: 'TapKeyPass · 2FA code',
    fieldButton: 'Fill with TapKeyPass from your phone',
    saveTitle: 'Save this sign-in to TapKeyPass?',
    saveBody: '{user} on {host}. It will be stored encrypted on your phone, which will ask you to confirm.',
    saveBodyNoUser: 'Sign-in for {host}. It will be stored encrypted on your phone, which will ask you to confirm.',
    saveAccept: 'Save to phone',
    saveDismiss: 'Not now',
    saveSent: 'Sent. Confirm it on your phone.',
    saveQueued: 'It will be sent as soon as your phone connects.',
  },
} as const;

export type PageTextKey = keyof (typeof TEXTS)['es'];

/** Idioma de los textos de la página según el navegador. */
export function pageLanguage(language: string = typeof navigator === 'undefined' ? 'en' : navigator.language): 'es' | 'en' {
  return language.toLowerCase().startsWith('es') ? 'es' : 'en';
}

/** Devuelve el texto en el idioma del navegador, sustituyendo `{clave}` por sus parámetros. */
export function pageText(key: PageTextKey, params: Readonly<Record<string, string>> = {}, language?: string): string {
  const template: string = TEXTS[pageLanguage(language)][key];
  return template.replace(/\{(\w+)\}/g, (match, name: string) => params[name] ?? match);
}
