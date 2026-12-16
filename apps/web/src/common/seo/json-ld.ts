/**
 * Datos estructurados JSON-LD (schema.org) para buscadores.
 * Autor: Ing. Heri Espinosa
 *
 * `serializeJsonLd` escapa los caracteres que permitirían cerrar la etiqueta <script> o romper
 * el JavaScript (`<`, `>`, `&`, U+2028, U+2029). Aunque hoy todo el contenido es propio, el
 * escape evita que un texto futuro se convierta en un vector de XSS.
 */

export type JsonLdValue = string | number | boolean | null | readonly JsonLdValue[] | { readonly [key: string]: JsonLdValue };

const UNSAFE_CHARACTERS: Readonly<Record<string, string>> = {
  '<': '\\u003c',
  '>': '\\u003e',
  '&': '\\u0026',
  '\u2028': '\\u2028',
  '\u2029': '\\u2029',
};

export function serializeJsonLd(value: JsonLdValue): string {
  return JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (character) => UNSAFE_CHARACTERS[character] ?? character);
}

export interface SoftwareJsonLdInput {
  readonly name: string;
  readonly description: string;
  readonly url: string;
  readonly inLanguage: string;
}

/** La aplicación (portada): plataformas reales y el plan Gratis como oferta. */
export function softwareApplicationJsonLd(input: SoftwareJsonLdInput): JsonLdValue {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: input.name,
    description: input.description,
    url: input.url,
    inLanguage: input.inLanguage,
    applicationCategory: 'SecurityApplication',
    operatingSystem: 'Android, iOS, Chrome, Edge, Firefox',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    author: { '@type': 'Person', name: 'Ing. Heri Espinosa' },
  };
}

export interface FaqEntry {
  readonly question: string;
  readonly answer: string;
}

/** Página de preguntas frecuentes. */
export function faqPageJsonLd(entries: readonly FaqEntry[], inLanguage: string): JsonLdValue {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    inLanguage,
    mainEntity: entries.map((entry) => ({
      '@type': 'Question',
      name: entry.question,
      acceptedAnswer: { '@type': 'Answer', text: entry.answer },
    })),
  };
}
