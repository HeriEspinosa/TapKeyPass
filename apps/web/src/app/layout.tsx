/**
 * Layout raíz mínimo. El documento HTML (con `lang` por idioma) lo genera
 * `app/[locale]/layout.tsx`; este archivo solo existe porque Next.js exige un layout raíz.
 * Autor: Ing. Heri Espinosa
 */
import type { ReactNode } from 'react';

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return children;
}
