/**
 * Organismo: cierre de página con el isotipo grande y dos llamadas a la acción.
 * Autor: Ing. Heri Espinosa
 */
import type { ReactNode } from 'react';
import { BrandMark } from '../atoms/BrandMark';
import { ButtonLink } from '../atoms/ButtonLink';

interface ClosingCtaProps {
  readonly title: ReactNode;
  readonly body: ReactNode;
  readonly primary: { readonly href: string; readonly label: string };
  readonly secondary?: { readonly href: string; readonly label: string };
}

export function ClosingCta({ title, body, primary, secondary }: ClosingCtaProps) {
  return (
    <section aria-labelledby="closing-title" className="tkp-container pb-20">
      <div className="flex flex-col items-start gap-8 rounded-xl border border-line bg-panel p-8 sm:flex-row sm:items-center sm:p-12">
        <BrandMark className="size-20 shrink-0 sm:size-24" />
        <div className="flex-1">
          <h2 id="closing-title" className="font-display text-3xl font-bold tracking-tight text-ink">
            {title}
          </h2>
          <p className="mt-3 max-w-2xl leading-relaxed text-muted">{body}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <ButtonLink href={primary.href}>{primary.label}</ButtonLink>
            {secondary ? (
              <ButtonLink href={secondary.href} variant="secondary">
                {secondary.label}
              </ButtonLink>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
