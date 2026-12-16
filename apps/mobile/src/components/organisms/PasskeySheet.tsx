/**
 * Organismo modal: petición de llave de acceso de un sitio (Fase 5b).
 * Autor: Ing. Heri Espinosa
 *
 * Aparece cuando la extensión reenvía un `navigator.credentials.create/get` de la página:
 * - Bóveda bloqueada: pide desbloquear (la petición espera hasta que caduque).
 * - Crear: explica qué sitio y qué cuenta, y deja elegir el espacio donde guardar la llave.
 * - Iniciar sesión: lista las llaves del sitio para elegir con cuál entrar.
 * - Ya existe: avisa de que esa cuenta ya tiene llave (el sitio solo lo sabe si el usuario lo acepta).
 * Siempre hay «Usar otro método» (el navegador usa su propio autenticador) y «Cancelar».
 * Crear o entrar pide la huella o el rostro.
 */

import { KeySquare } from 'lucide-react-native';
import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useMobileAppStore, type PasskeyDecision, type PendingPasskeyRequest } from '../../common/app-store.js';
import { useAppTheme, useThemedStyles } from '../../common/hooks/use-app-theme.js';
import { useNoticeText } from '../../common/hooks/use-notice-text.js';
import { type MobileTheme } from '../../common/tokens.js';
import { noticeFromError } from '../../core/notices.js';
import { planPasskeyRequest } from '../../core/passkey-requests.js';
import { PrimaryButton } from '../atoms/PrimaryButton.js';
import { WorkspacePicker } from '../molecules/WorkspacePicker.js';

export function PasskeySheet(): React.ReactElement | null {
  const pending = useMobileAppStore((s) => s.passkeyRequest);
  // La `key` reinicia la elección (llave y espacio) con cada petición nueva.
  return pending ? <PasskeySheetContent key={pending.request.requestId} pending={pending} /> : null;
}

function PasskeySheetContent({ pending }: { readonly pending: PendingPasskeyRequest }): React.ReactElement | null {
  const { t, i18n } = useTranslation();
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const noticeText = useNoticeText();
  const unlocked = useMobileAppStore((s) => s.unlocked);
  const items = useMobileAppStore((s) => s.items);
  const workspaces = useMobileAppStore((s) => s.workspaces);
  const syncOverview = useMobileAppStore((s) => s.syncOverview);
  const activeWorkspaceId = useMobileAppStore((s) => s.activeWorkspaceId);
  const unlockVault = useMobileAppStore((s) => s.unlockVault);
  const resolvePasskeyRequest = useMobileAppStore((s) => s.resolvePasskeyRequest);
  const { request } = pending;

  const plan = useMemo(() => (unlocked ? planPasskeyRequest(items, request) : null), [items, request, unlocked]);
  const editableWorkspaces = useMemo(
    () => workspaces.filter((workspace) => syncOverview?.roles[workspace.id] !== 'viewer'),
    [syncOverview, workspaces],
  );
  const [workspaceId, setWorkspaceId] = useState<string | null>(
    () =>
      editableWorkspaces.find((workspace) => workspace.id === activeWorkspaceId)?.id ??
      editableWorkspaces.find((workspace) => workspace.kind === 'personal')?.id ??
      editableWorkspaces[0]?.id ??
      null,
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const decide = useCallback(
    async (decision: PasskeyDecision) => {
      setBusy(true);
      try {
        await resolvePasskeyRequest(decision);
      } catch (err: unknown) {
        Alert.alert(t('passkey.sheetTitle'), noticeText(noticeFromError(err, 'error.CRYPTO_ERROR')));
      } finally {
        setBusy(false);
      }
    },
    [noticeText, resolvePasskeyRequest, t],
  );

  // `reject` y `fallback` se resuelven solos en la store, sin mostrar nada.
  if (plan && (plan.action === 'reject' || plan.action === 'fallback')) {
    return null;
  }

  const site = request.rpName && request.rpName.length > 0 ? `${request.rpName} (${request.rpId})` : request.rpId;
  const originHost = new URL(request.origin).host;
  const candidates = plan?.action === 'choose' ? plan.candidates : [];
  const chosenId = selectedId ?? candidates[0]?.id ?? null;
  const userLabel = request.user?.displayName || request.user?.name || '';

  let body: string;
  if (!plan) {
    body = t('passkey.lockedBody', { site });
  } else if (plan.action === 'create') {
    body = t('passkey.createBody', { site, user: userLabel });
  } else if (plan.action === 'excluded') {
    body = t('passkey.excludedBody', { site });
  } else {
    body = t('passkey.signInBody', { site });
  }

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      onRequestClose={() => void decide({ choice: 'decline' })}
      accessibilityViewIsModal
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet} accessibilityRole="alert">
          <View style={styles.titleRow}>
            <KeySquare size={22} color={theme.colors.brand} />
            <Text style={styles.title}>{t('passkey.sheetTitle')}</Text>
          </View>
          <Text style={styles.body}>{body}</Text>
          <Text style={styles.origin}>{t('passkey.originHint', { origin: originHost })}</Text>

          {plan?.action === 'create' ? (
            <>
              <Text style={styles.label}>{t('passkey.workspaceLabel')}</Text>
              <WorkspacePicker
                workspaces={editableWorkspaces}
                selectedId={workspaceId}
                onSelect={(id) => setWorkspaceId(id)}
                accessibilityLabel={t('passkey.workspaceLabel')}
              />
            </>
          ) : null}

          {candidates.length > 0 ? (
            <View accessibilityRole="radiogroup" style={styles.candidates}>
              {candidates.map((candidate) => {
                const selected = candidate.id === chosenId;
                const lastUsed = new Date(candidate.lastUsedAt ?? candidate.createdAt).toLocaleDateString(i18n.language);
                return (
                  <Pressable
                    key={candidate.id}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={t('passkey.candidateA11y', { user: candidate.userName, date: lastUsed })}
                    onPress={() => setSelectedId(candidate.id)}
                    style={[styles.candidate, selected && styles.candidateSelected]}
                  >
                    <Text style={styles.candidateName}>{candidate.userDisplayName || candidate.userName}</Text>
                    {candidate.userDisplayName && candidate.userDisplayName !== candidate.userName ? (
                      <Text style={styles.candidateDetail}>{candidate.userName}</Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          <Text style={styles.hint}>{t('passkey.privacyHint')}</Text>
          <View style={styles.actions}>
            {!plan ? (
              <PrimaryButton label={t('passkey.unlock')} disabled={busy} onPress={() => void unlockVault()} />
            ) : (
              <PrimaryButton
                label={
                  plan.action === 'create'
                    ? t('passkey.create')
                    : plan.action === 'excluded'
                      ? t('passkey.understood')
                      : t('passkey.signIn')
                }
                disabled={busy}
                onPress={() =>
                  void decide({ choice: 'approve', passkeyId: chosenId ?? undefined, workspaceId: workspaceId ?? undefined })
                }
              />
            )}
            {plan?.action !== 'excluded' ? (
              <PrimaryButton
                label={t('passkey.otherMethod')}
                variant="secondary"
                disabled={busy}
                onPress={() => void decide({ choice: 'fallback' })}
              />
            ) : null}
            <PrimaryButton
              label={t('passkey.cancel')}
              variant="secondary"
              disabled={busy}
              onPress={() => void decide({ choice: 'decline' })}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (theme: MobileTheme) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      justifyContent: 'flex-end',
      // Mismo velo que las demás hojas globales: Pino al 70 % en ambos esquemas.
      backgroundColor: `${theme.colors.qrInk}B3`,
    },
    sheet: {
      backgroundColor: theme.colors.panel,
      borderTopLeftRadius: theme.radius.xl,
      borderTopRightRadius: theme.radius.xl,
      borderColor: theme.colors.brand,
      borderTopWidth: 2,
      padding: theme.spacing.xl,
      gap: theme.spacing.sm,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    title: {
      fontFamily: theme.fonts.display,
      color: theme.colors.ink,
      fontSize: theme.fontSize.xl,
    },
    body: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.ink,
      fontSize: theme.fontSize.md,
      lineHeight: 22,
    },
    origin: {
      fontFamily: theme.fonts.mono,
      color: theme.colors.muted,
      fontSize: theme.fontSize.sm,
    },
    label: {
      fontFamily: theme.fonts.bold,
      color: theme.colors.muted,
      fontSize: theme.fontSize.sm,
      marginTop: theme.spacing.sm,
    },
    candidates: {
      gap: theme.spacing.sm,
    },
    candidate: {
      minHeight: 48,
      justifyContent: 'center',
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.sm,
      borderRadius: theme.radius.md,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
    },
    candidateSelected: {
      borderColor: theme.colors.brand,
      borderWidth: 2,
      backgroundColor: theme.colors.brandSoft,
    },
    candidateName: {
      fontFamily: theme.fonts.bold,
      color: theme.colors.ink,
      fontSize: theme.fontSize.md,
    },
    candidateDetail: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.muted,
      fontSize: theme.fontSize.sm,
    },
    hint: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.muted,
      fontSize: theme.fontSize.sm,
      lineHeight: 19,
    },
    actions: {
      gap: theme.spacing.sm,
      marginTop: theme.spacing.sm,
    },
  });
