/**
 * Pantalla del Escáner QR nativo (`expo-camera`).
 * Autor: Ing. Heri Espinosa
 *
 * Reconoce tres tipos de código:
 * - `otpauth://totp/...`: abre el formulario con el 2FA prellenado.
 * - `tkp://contact?...`: tarjeta de otro teléfono; `link` abre «Unirme a una bóveda» y
 *   `share` abre «Compartir un espacio» (Fase 4b).
 * - Cualquier otro: emparejamiento PQ-E2EE con la extensión.
 */

import { isContactUri, parseContactUri, parseOtpAuthUri } from '@tapkeypass/shared-crypto';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { router } from 'expo-router';
import { ShieldCheck } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMobileAppStore } from '../../src/common/app-store.js';
import { useNoticeText } from '../../src/common/hooks/use-notice-text.js';
import { useAppTheme, useThemedStyles } from '../../src/common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../src/common/tokens.js';
import { PrimaryButton } from '../../src/components/atoms/PrimaryButton.js';
import { noticeFromError } from '../../src/core/notices.js';

export default function QrScannerScreen(): React.ReactElement {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const noticeText = useNoticeText();
  const [permission, requestPermission] = useCameraPermissions();
  const [scannedLock, setScannedLock] = useState<boolean>(false);
  const [manualUri, setManualUri] = useState<string>('');

  const syncState = useMobileAppStore((s) => s.syncState);
  const syncNotice = useMobileAppStore((s) => s.syncNotice);
  const pairFromQrUri = useMobileAppStore((s) => s.pairFromQrUri);

  const handleBarcodeScanned = useCallback(
    (result: BarcodeScanningResult) => {
      if (scannedLock || !result.data) {
        return;
      }
      setScannedLock(true);

      // Si el QR corresponde a un código 2FA estándar `otpauth://totp/...`, abre el formulario prellenado.
      if (result.data.trim().toLowerCase().startsWith('otpauth://totp/')) {
        try {
          const parsedOtp = parseOtpAuthUri(result.data);
          router.push({
            pathname: '/credential/new',
            params: {
              prefillTotp: parsedOtp.config.secret,
              prefillService: parsedOtp.issuer,
              prefillUser: parsedOtp.accountName,
            },
          });
        } finally {
          setTimeout(() => setScannedLock(false), 1_500);
        }
        return;
      }

      // Tarjeta de otro teléfono: unirse a su bóveda o compartirle un espacio.
      if (isContactUri(result.data)) {
        try {
          const card = parseContactUri(result.data, Date.now());
          router.push({
            pathname: card.purpose === 'link' ? '/sync/join' : '/sync/invite',
            params: { uri: result.data.trim() },
          });
        } catch (err: unknown) {
          Alert.alert(t('scanner.title'), noticeText(noticeFromError(err, 'qr.invalid')));
        } finally {
          setTimeout(() => setScannedLock(false), 1_500);
        }
        return;
      }

      void pairFromQrUri(result.data);
      setTimeout(() => {
        setScannedLock(false);
        if (useMobileAppStore.getState().syncState === 'paired') {
          router.navigate('/(tabs)');
        }
      }, 1_800);
    },
    [noticeText, pairFromQrUri, scannedLock, t],
  );

  const handleManualPair = useCallback(() => {
    if (manualUri.trim().length > 0) {
      void pairFromQrUri(manualUri.trim());
    }
  }, [manualUri, pairFromQrUri]);

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right']}>
      <Text style={styles.title}>{t('scanner.title')}</Text>
      <Text style={styles.subtitle}>{t('scanner.subtitle')}</Text>

      <View style={styles.cameraFrame}>
        {permission?.granted ? (
          <CameraView
            style={styles.camera}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={scannedLock ? undefined : handleBarcodeScanned}
          />
        ) : (
          <View style={styles.permissionBox}>
            <Text style={styles.permissionText}>{t('scanner.permissionNeeded')}</Text>
            <PrimaryButton
              label={t('scanner.grantPermission')}
              onPress={() => void requestPermission()}
            />
          </View>
        )}
      </View>

      <View style={styles.statusCard}>
        <ShieldCheck size={18} color={theme.colors.brandInk} />
        <Text style={styles.statusText}>
          {t(`status.${syncState}`)}
          {syncNotice ? ` · ${noticeText(syncNotice)}` : ''}
        </Text>
      </View>

      <View style={styles.manualBox}>
        <TextInput
          value={manualUri}
          onChangeText={setManualUri}
          placeholder={t('scanner.manualPlaceholder')}
          placeholderTextColor={theme.colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.input}
        />
        <PrimaryButton
          label={t('scanner.manualCta')}
          variant="secondary"
          onPress={handleManualPair}
        />
      </View>
    </SafeAreaView>
  );
}

const createStyles = (theme: MobileTheme) =>
  StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
  },
  title: {
    fontFamily: theme.fonts.display,
    color: theme.colors.ink,
    fontSize: 20,
  },
  subtitle: {
    fontFamily: theme.fonts.regular,
    color: theme.colors.muted,
    fontSize: 13,
  },
  cameraFrame: {
    height: 290,
    borderRadius: theme.radius.xl,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: theme.colors.brand,
    backgroundColor: theme.colors.panel,
  },
  camera: {
    flex: 1,
  },
  permissionBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
  },
  permissionText: {
    fontFamily: theme.fonts.regular,
    color: theme.colors.ink,
    textAlign: 'center',
    fontSize: 14,
  },
  statusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: theme.colors.panel,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
  },
  statusText: {
    fontFamily: theme.fonts.regular,
    color: theme.colors.ink,
    fontSize: 12,
    flex: 1,
  },
  manualBox: {
    gap: theme.spacing.sm,
  },
  input: {
    fontFamily: theme.fonts.regular,
    backgroundColor: theme.colors.panel,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.radius.md,
    color: theme.colors.ink,
    paddingHorizontal: theme.spacing.md,
    height: 46,
    fontSize: 13,
  },
});
