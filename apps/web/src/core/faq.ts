/**
 * Preguntas frecuentes agrupadas por categoría. Cada `id` tiene pregunta y respuesta en i18n
 * (`Faq.items.<id>.question` / `.answer`).
 * Autor: Ing. Heri Espinosa
 */

export const FAQ_CATEGORY_IDS = ['general', 'security', 'devices', 'recovery', 'pricing', 'business'] as const;
export type FaqCategoryId = (typeof FAQ_CATEGORY_IDS)[number];

export const FAQ_ITEM_IDS = [
  'whatIs',
  'whyPhone',
  'browsers',
  'connection',
  'postQuantum',
  'relaySees',
  'computerCompromised',
  'lostPhone',
  'secondPhone',
  'revokeBrowser',
  'recoveryCode',
  'backups',
  'freeLimits',
  'oneTimePayment',
  'selfHost',
  'clientWorkspaces',
] as const;
export type FaqItemId = (typeof FAQ_ITEM_IDS)[number];

export const FAQ_CATEGORIES: Readonly<Record<FaqCategoryId, readonly FaqItemId[]>> = {
  general: ['whatIs', 'whyPhone', 'browsers', 'connection'],
  security: ['postQuantum', 'relaySees', 'computerCompromised'],
  devices: ['lostPhone', 'secondPhone', 'revokeBrowser'],
  recovery: ['recoveryCode', 'backups'],
  pricing: ['freeLimits', 'oneTimePayment'],
  business: ['selfHost', 'clientWorkspaces'],
};
