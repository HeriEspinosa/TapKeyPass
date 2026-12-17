/**
 * Mapa de páginas del sitio público: una sola fuente para la navegación, el sitemap y los
 * metadatos. Los textos (título, descripción, etiqueta) viven en los JSON de i18n con la misma
 * clave `id`.
 * Autor: Ing. Heri Espinosa
 */

export const SITE_PAGE_IDS = [
  'home',
  'howItWorks',
  'security',
  'pricing',
  'business',
  'faq',
  'roadmap',
  'download',
  'press',
  'privacy',
  'terms',
  'cookies',
  'deletion',
] as const;

export type SitePageId = (typeof SITE_PAGE_IDS)[number];

/** Dónde aparece el enlace a la página. */
export type SitePagePlacement = 'primary' | 'footer-product' | 'footer-company' | 'footer-legal' | 'none';

export type ChangeFrequency = 'weekly' | 'monthly' | 'yearly';

export interface SitePage {
  readonly id: SitePageId;
  /** Ruta sin idioma; empieza por `/`. */
  readonly path: `/${string}` | '/';
  readonly placement: SitePagePlacement;
  readonly priority: number;
  readonly changeFrequency: ChangeFrequency;
}

export const SITE_PAGES: readonly SitePage[] = [
  { id: 'home', path: '/', placement: 'none', priority: 1, changeFrequency: 'monthly' },
  { id: 'howItWorks', path: '/how-it-works', placement: 'primary', priority: 0.9, changeFrequency: 'monthly' },
  { id: 'security', path: '/security', placement: 'primary', priority: 0.9, changeFrequency: 'monthly' },
  { id: 'pricing', path: '/pricing', placement: 'primary', priority: 0.8, changeFrequency: 'monthly' },
  { id: 'business', path: '/business', placement: 'primary', priority: 0.7, changeFrequency: 'monthly' },
  { id: 'faq', path: '/faq', placement: 'primary', priority: 0.7, changeFrequency: 'monthly' },
  { id: 'download', path: '/download', placement: 'footer-product', priority: 0.8, changeFrequency: 'weekly' },
  { id: 'roadmap', path: '/roadmap', placement: 'footer-product', priority: 0.6, changeFrequency: 'weekly' },
  { id: 'press', path: '/press', placement: 'footer-company', priority: 0.4, changeFrequency: 'yearly' },
  { id: 'privacy', path: '/legal/privacy', placement: 'footer-legal', priority: 0.3, changeFrequency: 'yearly' },
  { id: 'terms', path: '/legal/terms', placement: 'footer-legal', priority: 0.3, changeFrequency: 'yearly' },
  { id: 'cookies', path: '/legal/cookies', placement: 'footer-legal', priority: 0.3, changeFrequency: 'yearly' },
  // Google Play exige una página web para pedir el borrado de la cuenta y sus datos.
  { id: 'deletion', path: '/legal/deletion', placement: 'footer-legal', priority: 0.3, changeFrequency: 'yearly' },
];

/** Devuelve la página con ese id. Lanza si no existe (error de programación, no de usuario). */
export function getSitePage(id: SitePageId): SitePage {
  const page = SITE_PAGES.find((candidate) => candidate.id === id);
  if (!page) {
    throw new Error(`Página desconocida: ${id}`);
  }
  return page;
}

export function pagesByPlacement(placement: SitePagePlacement): readonly SitePage[] {
  return SITE_PAGES.filter((page) => page.placement === placement);
}

/** Documentos legales servidos por la ruta dinámica `/legal/[document]`. */
export const LEGAL_DOCUMENT_IDS = ['privacy', 'terms', 'cookies', 'deletion'] as const;
export type LegalDocumentId = (typeof LEGAL_DOCUMENT_IDS)[number];

export function isLegalDocumentId(value: string): value is LegalDocumentId {
  return (LEGAL_DOCUMENT_IDS as readonly string[]).includes(value);
}

/** Secciones de cada documento legal (cada una tiene título y párrafos en i18n). */
export const LEGAL_SECTIONS = {
  privacy: ['site', 'product', 'relay', 'organizations', 'payments', 'breach', 'rights'],
  terms: ['service', 'beta', 'responsibility', 'license', 'changes'],
  cookies: ['none', 'storage', 'changes'],
  deletion: ['what', 'phone', 'browser', 'withoutPhone', 'kept', 'payments'],
} as const satisfies Record<LegalDocumentId, readonly string[]>;

/** Fecha de la última revisión de los borradores legales (ISO 8601). */
export const LEGAL_LAST_UPDATED = '2026-12-17';
