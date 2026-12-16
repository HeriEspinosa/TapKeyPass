/**
 * Organismo modal: oferta de guardado de un inicio de sesión escrito en el navegador (Fase 5).
 * Autor: Ing. Heri Espinosa
 *
 * Aparece cuando la extensión detecta que el usuario escribió (no inyectó) una contraseña y
 * pulsó «Guardar en el teléfono». La hoja:
 * 1. Explica qué se va a hacer: crear una cuenta nueva, actualizar la contraseña de una que ya
 *    existe con ese usuario, o nada si ya estaba guardada igual.
 * 2. Permite corregir el usuario (la página pudo no tener campo de usuario) y elegir el espacio
 *    donde guardarla; los espacios compartidos en modo lector no aparecen.
 * 3. Al confirmar pide la huella o el rostro; solo entonces se escribe en la bóveda.
 *
 * La contraseña capturada nunca se muestra en pantalla.
 */

import { KeyRound } from 'lucide-react-native';
import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Modal, StyleSheet, Text, TextInput, View } from 'react-native';
import { useMobileAppStore } from '../../common/app-store.js';
import type { BrowserSaveOffer } from '../../infrastructure/relay-sync.client.js';
import { useAppTheme, useThemedStyles } from '../../common/hooks/use-app-theme.js';
import { useNoticeText } from '../../common/hooks/use-notice-text.js';
import { type MobileTheme } from '../../common/tokens.js';
import { planCapturedLogin } from '../../core/captured-login.js';
import { noticeFromError } from '../../core/notices.js';
import { PrimaryButton } from '../atoms/PrimaryButton.js';
import { WorkspacePicker } from '../molecules/WorkspacePicker.js';

export function SaveOfferSheet(): React.ReactElement | null {
  const offer = useMobileAppStore((s) => s.saveOffer);
  // La `key` reinicia el formulario (usuario y espacio) con cada oferta nueva.
  return offer ? <SaveOfferContent key={offer.offerId} offer={offer} /> : null;
}

function SaveOfferContent({ offer }: { readonly offer: BrowserSaveOffer }): React.ReactElement {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const noticeText = useNoticeText();
  const items = useMobileAppStore((s) => s.items);
  const workspaces = useMobileAppStore((s) => s.workspaces);
  const syncOverview = useMobileAppStore((s) => s.syncOverview);
  const activeWorkspaceId = useMobileAppStore((s) => s.activeWorkspaceId);
  const resolveSaveOffer = useMobileAppStore((s) => s.resolveSaveOffer);

  const editableWorkspaces = useMemo(
    () => workspaces.filter((workspace) => syncOverview?.roles[workspace.id] !== 'viewer'),
    [syncOverview, workspaces],
  );
  const [username, setUsername] = useState(offer.username);
  // Espacio inicial: el activo si es editable; si no, el personal o el primero disponible.
  const [workspaceId, setWorkspaceId] = useState<string | null>(
    () =>
      editableWorkspaces.find((workspace) => workspace.id === activeWorkspaceId)?.id ??
      editableWorkspaces.find((workspace) => workspace.kind === 'personal')?.id ??
      editableWorkspaces[0]?.id ??
      null,
  );
  const [busy, setBusy] = useState(false);

  const plan = useMemo(
    () =>
      username.trim().length > 0
        ? planCapturedLogin(items, { hostname: offer.tabHostname, username, password: offer.password })
        : null,
    [items, offer, username],
  );

  const decide = useCallback(
    async (accept: boolean) => {
      setBusy(true);
      try {
        await resolveSaveOffer({ accept, username: username.trim(), workspaceId: workspaceId ?? undefined });
      } catch (err: unknown) {
        Alert.alert(t('saveOffer.title'), noticeText(noticeFromError(err, 'error.VALIDATION_ERROR')));
      } finally {
        setBusy(false);
      }
    },
    [noticeText, resolveSaveOffer, t, username, workspaceId],
  );

  const body =
    plan?.action === 'update'
      ? t('saveOffer.updateBody', { service: plan.serviceName })
      : plan?.action === 'unchanged'
        ? t('saveOffer.unchangedBody', { service: plan.serviceName })
        : t('saveOffer.createBody', { host: offer.tabHostname });
  const primaryLabel =
    plan?.action === 'update'
      ? t('saveOffer.update')
      : plan?.action === 'unchanged'
        ? t('saveOffer.close')
        : t('saveOffer.save');

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      onRequestClose={() => void decide(false)}
      accessibilityViewIsModal
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet} accessibilityRole="alert">
          <View style={styles.titleRow}>
            <KeyRound size={22} color={theme.colors.brand} />
            <Text style={styles.title}>{t('saveOffer.title')}</Text>
            {offer.formKind === 'signup' ? <Text style={styles.tag}>{t('saveOffer.signupTag')}</Text> : null}
          </View>
          <Text style={styles.host}>{offer.tabHostname}</Text>
          <Text style={styles.body}>{body}</Text>

          <Text style={styles.label} nativeID="save-offer-username">
            {t('saveOffer.usernameLabel')}
          </Text>
          <TextInput
            value={username}
            onChangeText={setUsername}
            placeholder={t('saveOffer.usernamePlaceholder')}
            placeholderTextColor={theme.colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabelledBy="save-offer-username"
            style={styles.input}
          />

          {plan?.action === 'create' ? (
            <>
              <Text style={styles.label}>{t('saveOffer.workspaceLabel')}</Text>
              <WorkspacePicker
                workspaces={editableWorkspaces}
                selectedId={workspaceId}
                onSelect={(id) => setWorkspaceId(id)}
                accessibilityLabel={t('saveOffer.workspaceLabel')}
              />
            </>
          ) : null}

          <Text style={styles.hint}>{t('saveOffer.privacyHint')}</Text>
          <View style={styles.actions}>
            <PrimaryButton
              label={primaryLabel}
              disabled={busy || username.trim().length === 0}
              onPress={() => void decide(true)}
            />
            <PrimaryButton
              label={t('saveOffer.notNow')}
              variant="secondary"
              disabled={busy}
              onPress={() => void decide(false)}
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
      // Mismo velo que la hoja del código de seguridad: Pino al 70 % en ambos esquemas.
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
      flex: 1,
      fontFamily: theme.fonts.display,
      color: theme.colors.ink,
      fontSize: theme.fontSize.xl,
    },
    tag: {
      fontFamily: theme.fonts.bold,
      color: theme.colors.ink,
      fontSize: theme.fontSize.sm,
      backgroundColor: theme.colors.warningSoft,
      borderRadius: theme.radius.md,
      paddingHorizontal: theme.spacing.sm,
      paddingVertical: 2,
    },
    host: {
      fontFamily: theme.fonts.mono,
      color: theme.colors.ink,
      fontSize: theme.fontSize.md,
    },
    body: {
      fontFamily: theme.fonts.regular,
      color: theme.colors.ink,
      fontSize: theme.fontSize.md,
      lineHeight: 22,
    },
    label: {
      fontFamily: theme.fonts.bold,
      color: theme.colors.muted,
      fontSize: theme.fontSize.sm,
      marginTop: theme.spacing.sm,
    },
    input: {
      fontFamily: theme.fonts.regular,
      backgroundColor: theme.colors.surface,
      borderColor: theme.colors.border,
      borderWidth: 1,
      borderRadius: theme.radius.md,
      color: theme.colors.ink,
      paddingHorizontal: theme.spacing.md,
      minHeight: 46,
      fontSize: theme.fontSize.md,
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
