'use client';
/**
 * Organismo: resultado de la verificación independiente y puntos de control de la auditoría.
 * Autor: Ing. Heri Espinosa
 *
 * - El estado (íntegra / rota) lo calcula el SERVIDOR DE LA CONSOLA al cargar la página, con la
 *   cadena completa y el algoritmo compartido; aquí solo se muestra.
 * - «Descargar punto de control» solo aparece con la cadena íntegra.
 * - «Comprobar punto de control»: la persona elige el archivo que guardó; su contenido (texto de
 *   unos 200 bytes) va a una acción de servidor que lo valida con Zod y lo compara con la cadena
 *   actual. El archivo nunca se envía al relay.
 */
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import { useTranslations } from 'next-intl';
import { useState, useTransition, type FormEvent } from 'react';
import { checkCheckpointAction } from '../../app/[locale]/orgs/[orgId]/actions';
import { CHECKPOINT_MAX_CHARS, type AuditReport } from '../../core/audit-report';

interface AuditToolsProps {
  readonly orgId: string;
  readonly report: AuditReport;
}

interface Notice {
  readonly severity: 'success' | 'error' | 'warning';
  readonly text: string;
}

export function AuditTools({ orgId, report }: AuditToolsProps) {
  const t = useTranslations('Audit');
  const tErrors = useTranslations('Errors');
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<Notice | null>(null);

  const statusText =
    report.status === 'intact'
      ? t('status.intact', { count: report.checked })
      : t(`status.${report.status}`, { seq: report.brokenAtSeq ?? report.mismatchAtSeq ?? 0 });

  const check = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const file = new FormData(event.currentTarget).get('checkpoint');
    if (!(file instanceof File) || file.size === 0) {
      setNotice({ severity: 'warning', text: t('checkResult.noFile') });
      return;
    }
    if (file.size > CHECKPOINT_MAX_CHARS) {
      setNotice({ severity: 'error', text: t('checkResult.invalid') });
      return;
    }
    startTransition(async () => {
      const result = await checkCheckpointAction({ orgId, text: await file.text() });
      if (!result.ok) {
        setNotice({ severity: 'error', text: tErrors(result.error) });
      } else if (result.result.kind === 'file') {
        setNotice({ severity: 'error', text: t(`checkResult.${result.result.reason}`) });
      } else if (result.result.status === 'intact') {
        setNotice({ severity: 'success', text: t('checkResult.intact', { seq: result.result.seq }) });
      } else {
        setNotice({ severity: 'error', text: t(`status.${result.result.status}`, { seq: result.result.seq }) });
      }
    });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section aria-labelledby="verify-title" className="rounded-lg border border-line bg-panel p-5">
        <h2 id="verify-title" className="font-display text-xl font-bold">
          {t('verifyTitle')}
        </h2>
        <p className="mt-2 text-muted">{t('verifyBody')}</p>
        <Alert severity={report.status === 'intact' ? 'success' : 'error'} className="mt-4" data-testid="audit-status">
          {statusText}
        </Alert>
      </section>

      <section aria-labelledby="checkpoint-title" className="rounded-lg border border-line bg-panel p-5">
        <h2 id="checkpoint-title" className="font-display text-xl font-bold">
          {t('checkpointTitle')}
        </h2>
        <p className="mt-2 text-muted">{t('checkpointBody')}</p>
        {report.status === 'intact' ? (
          <Button component="a" href={`/api/orgs/${orgId}/audit/checkpoint`} download variant="contained" className="mt-4">
            {t('download')}
          </Button>
        ) : (
          <p className="mt-4 font-semibold text-danger-ink">{t('downloadUnavailable')}</p>
        )}
        <form onSubmit={check} className="mt-6 flex flex-col gap-3">
          <label htmlFor="checkpoint-file" className="font-semibold">
            {t('checkLabel')}
          </label>
          <input id="checkpoint-file" name="checkpoint" type="file" accept="application/json,.json" className="text-sm" />
          <div>
            <Button type="submit" variant="outlined" disabled={pending}>
              {t('checkButton')}
            </Button>
          </div>
        </form>
        <div aria-live="polite" className="mt-4">
          {notice ? (
            <Alert severity={notice.severity} data-testid="checkpoint-result">
              {notice.text}
            </Alert>
          ) : null}
        </div>
      </section>
    </div>
  );
}
