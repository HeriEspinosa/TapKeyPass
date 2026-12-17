/**
 * Organismo: tabla de eventos de auditoría, del más reciente al más antiguo (render en servidor).
 * Autor: Ing. Heri Espinosa
 *
 * Muestra quién (operador, miembro o persona de la consola con su referencia seudónima), qué y
 * cuándo, en UTC. Los identificadores se acortan a 8 caracteres para leerlos; el número de
 * evento (`seq`) es el que citan la verificación y los puntos de control.
 */
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import type { AuditActor, AuditEvent } from '@tapkeypass/shared-types';
import { useFormatter, useTranslations } from 'next-intl';

export const AUDIT_ROWS_SHOWN = 200;

interface AuditEventsTableProps {
  readonly events: readonly AuditEvent[];
}

export function AuditEventsTable({ events }: AuditEventsTableProps) {
  const t = useTranslations('Audit');
  const format = useFormatter();
  const latest = [...events].reverse().slice(0, AUDIT_ROWS_SHOWN);

  const actorText = (actor: AuditActor): string => {
    switch (actor.type) {
      case 'operator':
        return t('actor.operator');
      case 'member':
        return t('actor.member', { id: actor.memberId.slice(0, 8) });
      case 'sso':
        return t('actor.sso', { ref: actor.ref.slice(0, 8) });
    }
  };

  if (events.length === 0) {
    return <p className="text-muted">{t('empty')}</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      {events.length > latest.length ? (
        <p className="text-sm text-muted">{t('showingLatest', { shown: latest.length, total: events.length })}</p>
      ) : null}
      <TableContainer className="rounded-lg border border-line bg-panel">
        <Table size="small">
          <caption className="sr-only">{t('caption')}</caption>
          <TableHead>
            <TableRow>
              <TableCell component="th" scope="col">{t('columns.seq')}</TableCell>
              <TableCell component="th" scope="col">{t('columns.at')}</TableCell>
              <TableCell component="th" scope="col">{t('columns.actor')}</TableCell>
              <TableCell component="th" scope="col">{t('columns.action')}</TableCell>
              <TableCell component="th" scope="col">{t('columns.detail')}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {latest.map((event) => (
              <TableRow key={event.eventId}>
                <TableCell component="th" scope="row" className="font-mono">
                  {event.seq}
                </TableCell>
                <TableCell>
                  {format.dateTime(new Date(event.at), { dateStyle: 'medium', timeStyle: 'medium', timeZoneName: 'short' })}
                </TableCell>
                <TableCell>{actorText(event.actor)}</TableCell>
                <TableCell>{t(`actions.${event.action}`)}</TableCell>
                <TableCell className="font-mono">{event.detail ?? '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </div>
  );
}
