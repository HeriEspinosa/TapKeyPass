/**
 * Molécula: ilustración del toque. El contorno del isotipo (teléfono con dientes de llave)
 * hace de marco y dentro aparece una solicitud de inicio de sesión lista para aprobar; al lado,
 * el campo del navegador ya relleno.
 * Autor: Ing. Heri Espinosa
 *
 * Accesibilidad: todo el dibujo es decorativo (`aria-hidden`) y su contenido se describe en un
 * `figcaption` solo para lectores de pantalla.
 *
 * Geometría: el SVG recorta el isotipo con `viewBox="14 2 36 60"` (proporción 3:5). Los
 * porcentajes del contenido salen de esa retícula: la pared izquierda está en x=18 (≈13 %) y
 * los dientes empiezan en x=40 (≈72 %), así que el texto vive entre el 16 % y el 69 % del ancho.
 */
import { Check, FingerprintPattern } from 'lucide-react';
import { BRAND_MARK_OUTLINE_PATH } from '../../common/constants/brand-mark';

export interface PhoneApprovalTexts {
  readonly description: string;
  readonly request: string;
  readonly from: string;
  readonly domain: string;
  readonly verified: string;
  readonly account: string;
  readonly approve: string;
  readonly decline: string;
  readonly filled: string;
}

export function PhoneApproval({ texts }: { readonly texts: PhoneApprovalTexts }) {
  return (
    <figure className="relative mx-auto w-full max-w-[17rem] sm:max-w-[19rem]">
      <figcaption className="sr-only">{texts.description}</figcaption>
      <div aria-hidden="true" className="relative aspect-[3/5] w-full">
        <svg viewBox="14 2 36 60" className="absolute inset-0 size-full" focusable="false">
          <path
            d={BRAND_MARK_OUTLINE_PATH}
            className="fill-panel stroke-ink"
            strokeWidth={1.4}
            strokeLinejoin="round"
          />
          <circle cx={32} cy={10.5} r={1.5} className="tkp-signal-dot fill-brand" />
        </svg>

        <div className="absolute top-[21%] right-[31%] bottom-[11%] left-[16%] flex flex-col gap-2 text-[11px] leading-snug">
          <p className="font-mono text-[10px] font-medium uppercase tracking-wider text-muted">{texts.request}</p>
          <p className="text-muted">{texts.from}</p>
          <div className="rounded-sm border border-line bg-panel-elevated p-2">
            <p className="font-mono text-xs font-medium break-all text-ink">{texts.domain}</p>
            <p className="mt-1 flex items-center gap-1 text-ink">
              <Check className="size-3 text-success" strokeWidth={3} />
              {texts.verified}
            </p>
          </div>
          <p className="font-mono break-all text-ink">{texts.account}</p>
          <div className="mt-auto flex flex-col gap-1.5">
            <span className="flex items-center justify-center gap-1.5 rounded-md bg-brand px-2 py-2 text-center text-xs leading-tight font-semibold text-on-brand">
              <FingerprintPattern className="size-4 shrink-0" strokeWidth={1.75} />
              {texts.approve}
            </span>
            <span className="text-center text-muted">{texts.decline}</span>
          </div>
        </div>

        <div className="absolute bottom-[18%] -left-6 w-40 rounded-md border border-line bg-panel p-3 shadow-lg sm:-left-20 sm:w-44">
          <p className="font-mono text-[10px] text-muted">{texts.domain}</p>
          <p className="mt-2 rounded-sm border border-line px-2 py-1.5 font-mono text-xs tracking-[0.25em] text-ink">
            ••••••••••
          </p>
          <p className="mt-1.5 flex items-center gap-1 text-[11px] text-ink">
            <Check className="size-3 text-success" strokeWidth={3} />
            {texts.filled}
          </p>
        </div>
      </div>
    </figure>
  );
}
