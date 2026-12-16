/**
 * Molécula: paso numerado («01», «02»…) para flujos de varios pasos.
 * Autor: Ing. Heri Espinosa
 *
 * Se usa dentro de un `<ol>`: el número visible es decorativo porque la lista ya numera los
 * pasos para los lectores de pantalla.
 */
import type { ReactNode } from 'react';

interface NumberedStepProps {
  readonly index: number;
  readonly title?: ReactNode;
  readonly body: ReactNode;
}

export function NumberedStep({ index, title, body }: NumberedStepProps) {
  return (
    <li className="flex gap-4 border-t-2 border-line pt-5">
      <span aria-hidden="true" className="font-mono text-sm font-medium text-brand-ink">
        {String(index).padStart(2, '0')}
      </span>
      <div>
        {title ? <h3 className="font-display text-lg font-semibold text-ink">{title}</h3> : null}
        <p className={`${title ? 'mt-2' : ''} leading-relaxed text-muted`}>{body}</p>
      </div>
    </li>
  );
}
