'use client';
/**
 * Organismo: tabla de miembros con cambio de rol y «Quitar» (con confirmación).
 * Autor: Ing. Heri Espinosa
 *
 * - Usa MUI (Table, Dialog, Alert) según la regla del proyecto para componentes complejos.
 * - El rol se cambia con un `select` NATIVO (`TextField select` en modo nativo): mejor soporte en
 *   lectores de pantalla y teclado que un menú simulado. Cada uno tiene su nombre accesible.
 * - Solo se ofrecen las acciones que el rol de consola permite (`capabilities`); el relay vuelve a
 *   comprobarlo y, si algo cambió entretanto, el aviso de error lo explica.
 * - Tras cada cambio se refresca la página desde el servidor (datos siempre del relay).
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
import { OrgRoleSchema, type OrgMember, type OrgRole } from '@tapkeypass/shared-types';
import { useFormatter, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { removeMemberAction, setMemberRoleAction, type ActionResult } from '../../app/[locale]/orgs/[orgId]/actions';
import { canManageMember, type ConsoleCapabilities } from '../../core/capabilities';

interface MembersTableProps {
  readonly orgId: string;
  readonly members: readonly OrgMember[];
  readonly capabilities: ConsoleCapabilities;
}

interface Notice {
  readonly severity: 'success' | 'error';
  readonly text: string;
}

export function MembersTable({ orgId, members, capabilities }: MembersTableProps) {
  const t = useTranslations('Members');
  const tRoles = useTranslations('Common.orgRoles');
  const tErrors = useTranslations('Errors');
  const tCommon = useTranslations('Common');
  const format = useFormatter();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [removing, setRemoving] = useState<OrgMember | null>(null);

  const finish = (result: ActionResult, successText: string) => {
    setNotice(result.ok ? { severity: 'success', text: successText } : { severity: 'error', text: tErrors(result.error) });
    if (result.ok) {
      router.refresh();
    }
  };

  const changeRole = (member: OrgMember, value: string) => {
    const role = OrgRoleSchema.safeParse(value);
    if (!role.success || role.data === member.role) {
      return;
    }
    startTransition(async () => finish(await setMemberRoleAction({ orgId, memberId: member.memberId, role: role.data }), t('roleUpdated')));
  };

  const confirmRemove = () => {
    const target = removing;
    setRemoving(null);
    if (target) {
      startTransition(async () => finish(await removeMemberAction({ orgId, memberId: target.memberId }), t('removed')));
    }
  };

  if (members.length === 0) {
    return <p className="text-muted">{t('empty')}</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <div aria-live="polite">{notice ? <Alert severity={notice.severity}>{notice.text}</Alert> : null}</div>
      <TableContainer className="rounded-lg border border-line bg-panel">
        <Table aria-busy={pending}>
          <caption className="sr-only">{t('caption')}</caption>
          <TableHead>
            <TableRow>
              <TableCell component="th" scope="col">{t('columns.name')}</TableCell>
              <TableCell component="th" scope="col">{t('columns.role')}</TableCell>
              <TableCell component="th" scope="col">{t('columns.devices')}</TableCell>
              <TableCell component="th" scope="col">{t('columns.joined')}</TableCell>
              <TableCell component="th" scope="col">{t('columns.actions')}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {members.map((member) => {
              const manageable = canManageMember(capabilities, member.role);
              const active = member.devices.filter((device) => device.revokedAt === null);
              return (
                <TableRow key={member.memberId}>
                  <TableCell component="th" scope="row" className="font-semibold">
                    {member.label}
                  </TableCell>
                  <TableCell>
                    {manageable ? (
                      <TextField
                        select
                        size="small"
                        value={member.role}
                        disabled={pending}
                        onChange={(event) => changeRole(member, event.target.value)}
                        slotProps={{ select: { native: true }, htmlInput: { 'aria-label': t('roleFor', { name: member.label }) } }}
                      >
                        {capabilities.assignableRoles.map((role: OrgRole) => (
                          <option key={role} value={role}>
                            {tRoles(role)}
                          </option>
                        ))}
                      </TextField>
                    ) : (
                      tRoles(member.role)
                    )}
                  </TableCell>
                  <TableCell>
                    {t('devicesCount', { count: active.length })}
                    {active.length > 0 ? (
                      <span className="block text-sm text-muted">
                        {active.map((device) => t(`platforms.${device.platform}`)).join(', ')}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell>{format.dateTime(new Date(member.joinedAt), { dateStyle: 'medium' })}</TableCell>
                  <TableCell>
                    {manageable ? (
                      <Button
                        color="error"
                        variant="outlined"
                        disabled={pending}
                        aria-label={t('removeLabel', { name: member.label })}
                        onClick={() => setRemoving(member)}
                      >
                        {t('remove')}
                      </Button>
                    ) : (
                      <span className="text-sm text-muted">{t('notManageable')}</span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>

      <Dialog open={removing !== null} onClose={() => setRemoving(null)} aria-labelledby="remove-member-title" aria-describedby="remove-member-body">
        <DialogTitle id="remove-member-title">{t('removeTitle', { name: removing?.label ?? '' })}</DialogTitle>
        <DialogContent>
          <DialogContentText id="remove-member-body">{t('removeBody')}</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRemoving(null)}>{tCommon('cancel')}</Button>
          <Button color="error" variant="contained" onClick={confirmRemove}>
            {t('removeConfirm')}
          </Button>
        </DialogActions>
      </Dialog>
    </div>
  );
}
