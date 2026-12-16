'use client';

/**
 * Átomo (cliente): abre el diálogo de impresión del navegador para imprimir o guardar la página
 * como PDF. Los estilos `@media print` ocultan la navegación (`.tkp-no-print`).
 * Autor: Ing. Heri Espinosa
 */
import { Printer } from 'lucide-react';

export function PrintButton({ label }: { readonly label: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="tkp-no-print inline-flex min-h-11 items-center gap-2 rounded-md border border-line bg-panel px-4 py-2 text-sm font-semibold text-ink hover:border-brand hover:text-brand-ink"
    >
      <Printer aria-hidden="true" className="size-4" strokeWidth={1.75} />
      {label}
    </button>
  );
}
