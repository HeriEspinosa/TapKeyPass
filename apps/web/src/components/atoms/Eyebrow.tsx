/**
 * Átomo: antetítulo en monoespaciada, como las etiquetas de los códigos de seguridad.
 * Autor: Ing. Heri Espinosa
 */
import type { ReactNode } from 'react';

export function Eyebrow({ children }: { readonly children: ReactNode }) {
  return <p className="font-mono text-xs font-medium uppercase tracking-[0.14em] text-brand-ink">{children}</p>;
}
