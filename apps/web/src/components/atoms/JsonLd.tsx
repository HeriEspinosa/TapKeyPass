/**
 * Átomo: bloque de datos estructurados JSON-LD, serializado con escape anti-XSS.
 * Autor: Ing. Heri Espinosa
 */
import { type JsonLdValue, serializeJsonLd } from '../../common/seo/json-ld';

export function JsonLd({ data }: { readonly data: JsonLdValue }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}
