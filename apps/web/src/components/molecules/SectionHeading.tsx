/**
 * Molécula: antetítulo + título + entradilla.
 * Autor: Ing. Heri Espinosa
 *
 * `level="h1"` para la cabecera de cada página (un solo h1 por página); `h2` para secciones.
 * Si se pasa `id`, el título lo lleva para que la sección pueda etiquetarse con
 * `aria-labelledby`.
 */
import type { ReactNode } from 'react';
import { Eyebrow } from '../atoms/Eyebrow';

interface SectionHeadingProps {
  readonly title: ReactNode;
  readonly eyebrow?: ReactNode;
  readonly lead?: ReactNode;
  readonly level?: 'h1' | 'h2';
  readonly id?: string;
}

export function SectionHeading({ title, eyebrow, lead, level = 'h2', id }: SectionHeadingProps) {
  const Heading = level;
  const size =
    level === 'h1' ? 'text-4xl sm:text-5xl lg:text-6xl leading-[1.05]' : 'text-3xl sm:text-4xl leading-tight';
  return (
    <div className="max-w-3xl">
      {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
      <Heading id={id} className={`mt-3 font-display font-bold tracking-tight text-ink ${size}`}>
        {title}
      </Heading>
      {lead ? <p className="mt-5 text-lg leading-relaxed text-muted">{lead}</p> : null}
    </div>
  );
}
