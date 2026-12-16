/**
 * Molécula: afirmación verificable con sus rutas de evidencia en el repositorio.
 * Autor: Ing. Heri Espinosa
 *
 * Si el sitio tiene configurada la URL del código fuente, cada ruta enlaza al archivo; si no,
 * se muestra como texto para que cualquiera la busque en su copia del repositorio.
 */
import { CodeLine } from '../atoms/CodeLine';

interface ClaimCardProps {
  readonly title: string;
  readonly body: string;
  readonly evidenceLabel: string;
  readonly evidence: readonly string[];
  readonly sourceUrl: string | undefined;
}

export function ClaimCard({ title, body, evidenceLabel, evidence, sourceUrl }: ClaimCardProps) {
  return (
    <article className="flex h-full flex-col rounded-lg border border-line bg-panel p-6">
      <h3 className="font-display text-lg font-semibold text-ink">{title}</h3>
      <p className="mt-2 leading-relaxed text-muted">{body}</p>
      <p className="mt-5 font-mono text-xs font-medium uppercase tracking-wider text-muted">{evidenceLabel}</p>
      <ul className="mt-2 flex flex-col gap-2">
        {evidence.map((path) => (
          <li key={path}>
            {sourceUrl ? (
              <a
                href={`${sourceUrl}/blob/main/${path}`}
                rel="noopener noreferrer"
                className="block rounded-sm font-mono text-sm break-all text-brand-ink underline underline-offset-4"
              >
                {path}
              </a>
            ) : (
              <CodeLine>{path}</CodeLine>
            )}
          </li>
        ))}
      </ul>
    </article>
  );
}
