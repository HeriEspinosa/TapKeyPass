/**
 * Molécula: pregunta desplegable con `<details>`/`<summary>` nativos.
 * Autor: Ing. Heri Espinosa
 *
 * Accesible sin JavaScript: el navegador gestiona el teclado, el estado expandido y el anuncio
 * a lectores de pantalla. Sustituye al acordeón de MUI (decisión de la Fase 6: MUI llega con la
 * consola de administración de la Fase 7).
 */
import { Plus } from 'lucide-react';

interface FaqItemProps {
  readonly question: string;
  readonly answer: string;
}

export function FaqItem({ question, answer }: FaqItemProps) {
  return (
    <details className="tkp-disclosure group border-b border-line">
      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-4 py-4 font-display text-lg font-semibold text-ink hover:text-brand-ink">
        <span>{question}</span>
        <Plus aria-hidden="true" className="tkp-disclosure-icon size-5 shrink-0 text-brand-ink" strokeWidth={2} />
      </summary>
      <p className="pb-5 leading-relaxed text-muted">{answer}</p>
    </details>
  );
}
