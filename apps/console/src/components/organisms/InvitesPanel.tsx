'use client';
/**
 * Organismo: crear, ver y anular invitaciones de un solo uso.
 * Autor: Ing. Heri Espinosa
 *
 * Proceso de «Crear invitación»:
 * 1. La persona elige el rol (solo los que su rol de consola puede asignar) y la validez en horas.
 * 2. La acción de servidor valida con Zod y pide el código al relay.
 * 3. El código se muestra UNA vez en un diálogo con «Copiar código»: el relay solo guarda su huella.
 * Con acceso de solo lectura, el formulario no aparece (y el relay lo rechazaría igualmente).
 */
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import { ORGANIZATION_LIMITS, type OrgInvite } from '@tapkeypass/shared-types';
import { useFormatter, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, useTransition, type FormEvent } from 'react';
import { createInviteAction, revokeInviteAction } from '../../app/[locale]/orgs/[orgId]/actions';
import type { ConsoleCapabilities } from '../../core/capabilities';

interface InvitesPanelProps {
  readonly orgId: string;
  readonly invites: readonly OrgInvite[];
  readonly capabilities: ConsoleCapabilities;
}

interface Notice {
  readonly severity: 'success' | 'error';
  readonly text: string;
}

export function InvitesPanel({ orgId, invites, capabilities }: InvitesPanelProps) {
  const t = useTranslations('Invites');
  const tRoles = useTranslations('Common.orgRoles');
  const tErrors = useTranslations('Errors');
  const tCommon = useTranslations('Common');
  const format = useFormatter();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [created, setCreated] = useState<{ code: string; expiresAt: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const firstRole = capabilities.assignableRoles[0] ?? 'member';

  const dateOf = (ms: number) => format.dateTime(new Date(ms), { dateStyle: 'medium', timeStyle: 'short' });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await createInviteAction({ orgId, role: form.get('role'), ttlHours: form.get('ttlHours') });
      if (result.ok) {
        setNotice(null);
        setCopied(false);
        setCreated({ code: result.code, expiresAt: result.expiresAt });
        router.refresh();
      } else {
        setNotice({ severity: 'error', text: tErrors(result.error) });
      }
    });
  };

  const revoke = (invite: OrgInvite) => {
    startTransition(async () => {
      const result = await revokeInviteAction({ orgId, inviteId: invite.inviteId });
      setNotice(result.ok ? { severity: 'success', text: t('revoked') } : { severity: 'error', text: tErrors(result.error) });
      if (result.ok) {
        router.refresh();
      }
    });
  };

  const copy = async () => {
    if (created) {
      await navigator.clipboard.writeText(created.code);
      setCopied(true);
    }
  };

  return (
    <div className="flex flex-col gap-8">
      <div aria-live="polite">{notice ? <Alert severity={notice.severity}>{notice.text}</Alert> : null}</div>

      {capabilities.canWrite ? (
        <section aria-labelledby="new-invite-title" className="rounded-lg border border-line bg-panel p-5">
          <h2 id="new-invite-title" className="font-display text-xl font-bold">
            {t('createTitle')}
          </h2>
          <form onSubmit={submit} className="mt-4 flex flex-wrap items-start gap-4">
            <TextField select name="role" label={t('roleLabel')} defaultValue={firstRole} slotProps={{ select: { native: true } }} className="min-w-48">
              {capabilities.assignableRoles.map((role) => (
                <option key={role} value={role}>
                  {tRoles(role)}
                </option>
              ))}
            </TextField>
            <TextField
              name="ttlHours"
              type="number"
              label={t('ttlLabel')}
              defaultValue={ORGANIZATION_LIMITS.INVITE_DEFAULT_TTL_HOURS}
              helperText={t('ttlHelp')}
              required
              slotProps={{ htmlInput: { min: 1, max: ORGANIZATION_LIMITS.INVITE_MAX_TTL_HOURS, step: 1 } }}
            />
            <Button type="submit" variant="contained" size="large" disabled={pending} className="min-h-14">
              {t('create')}
            </Button>
          </form>
        </section>
      ) : null}

      <section aria-labelledby="invite-list-title">
        <h2 id="invite-list-title" className="font-display text-xl font-bold">
          {t('listTitle')}
        </h2>
        {invites.length === 0 ? (
          <p className="mt-3 text-muted">{t('empty')}</p>
        ) : (
          <TableContainer className="mt-4 rounded-lg border border-line bg-panel">
            <Table aria-busy={pending}>
              <caption className="sr-only">{t('caption')}</caption>
              <TableHead>
                <TableRow>
                  <TableCell component="th" scope="col">{t('columns.role')}</TableCell>
                  <TableCell component="th" scope="col">{t('columns.created')}</TableCell>
                  <TableCell component="th" scope="col">{t('columns.expires')}</TableCell>
                  {capabilities.canWrite ? <TableCell component="th" scope="col">{t('columns.actions')}</TableCell> : null}
                </TableRow>
              </TableHead>
              <TableBody>
                {invites.map((invite) => (
                  <TableRow key={invite.inviteId}>
                    <TableCell component="th" scope="row">{tRoles(invite.role)}</TableCell>
                    <TableCell>{dateOf(invite.createdAt)}</TableCell>
                    <TableCell>{dateOf(invite.expiresAt)}</TableCell>
                    {capabilities.canWrite ? (
                      <TableCell>
                        {capabilities.assignableRoles.includes(invite.role) ? (
                          <Button
                            color="error"
                            variant="outlined"
                            disabled={pending}
                            aria-label={t('revokeLabel', { role: tRoles(invite.role), date: dateOf(invite.expiresAt) })}
                            onClick={() => revoke(invite)}
                          >
                            {t('revoke')}
                          </Button>
                        ) : null}
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </section>

      <Dialog open={created !== null} onClose={() => setCreated(null)} aria-labelledby="invite-code-title" aria-describedby="invite-code-body">
        <DialogTitle id="invite-code-title">{t('codeTitle')}</DialogTitle>
        <DialogContent>
          <DialogContentText id="invite-code-body">{t('codeBody')}</DialogContentText>
          <p className="mt-4 rounded-md bg-panel-elevated p-4 text-center font-mono text-xl tracking-wider break-all text-ink" data-testid="invite-code">
            {created?.code}
          </p>
          {created ? <p className="mt-2 text-sm text-muted">{t('codeExpires', { date: dateOf(created.expiresAt) })}</p> : null}
          <p aria-live="polite" className="mt-2 min-h-6 text-sm font-semibold text-success-ink">
            {copied ? t('copied') : ''}
          </p>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => void copy()}>{t('copy')}</Button>
          <Button variant="contained" onClick={() => setCreated(null)}>
            {tCommon('close')}
          </Button>
        </DialogActions>
      </Dialog>
    </div>
  );
}
