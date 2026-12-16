/**
 * Átomo: una línea de comando o una ruta del repositorio en monoespaciada.
 * Autor: Ing. Heri Espinosa
 *
 * El texto puede romper en cualquier carácter para que las rutas largas no desborden en móvil.
 */
import type { ReactNode } from 'react';

export function CodeLine({ children }: { readonly children: ReactNode }) {
  return (
    <code className="block rounded-sm border border-line bg-panel-elevated px-3 py-2 font-mono text-sm break-all text-ink">
      {children}
    </code>
  );
}
