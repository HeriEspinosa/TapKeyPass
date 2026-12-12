/**
 * Pantalla del Escáner QR nativo (`expo-camera`) para vinculación PQ-E2EE con la extensión.
 * Autor: Ing. Heri Espinosa
 */

import { parseOtpAuthUri } from '@tapkeypass/shared-crypto';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { router } from 'expo-router';
import { ShieldCheck } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMobileAppStore } from '../../src/common/app-store.js';
import { useNoticeText } from '../../src/common/hooks/use-notice-text.js';
import { MOBILE_TOKENS } from '../../src/common/tokens.js';
import { PrimaryButton } from '../../src/components/atoms/PrimaryButton.js';

export default function QrScannerScreen(): React.ReactElement {
  const { t } = useTranslation();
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

      pairFromQrUri(result.data);
      setTimeout(() => {
        setScannedLock(false);
        if (useMobileAppStore.getState().syncState === 'paired') {
          router.navigate('/(tabs)');
        }
      }, 1_800);
    },
    [pairFromQrUri, scannedLock],
  );

  const handleManualPair = useCallback(() => {
    if (manualUri.trim().length > 0) {
      pairFromQrUri(manualUri.trim());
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
        <ShieldCheck size={18} color="#5EEAD4" />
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
          placeholderTextColor={MOBILE_TOKENS.colors.muted}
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

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: MOBILE_TOKENS.colors.surface,
    padding: MOBILE_TOKENS.spacing.lg,
    gap: MOBILE_TOKENS.spacing.md,
  },
  title: {
    color: MOBILE_TOKENS.colors.ink,
    fontSize: 20,
    fontWeight: '800',
  },
  subtitle: {
    color: MOBILE_TOKENS.colors.muted,
    fontSize: 13,
  },
  cameraFrame: {
    height: 290,
    borderRadius: MOBILE_TOKENS.radius.xl,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: MOBILE_TOKENS.colors.brand,
    backgroundColor: MOBILE_TOKENS.colors.panel,
  },
  camera: {
    flex: 1,
  },
  permissionBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: MOBILE_TOKENS.spacing.lg,
    gap: MOBILE_TOKENS.spacing.md,
  },
  permissionText: {
    color: MOBILE_TOKENS.colors.ink,
    textAlign: 'center',
    fontSize: 14,
  },
  statusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: MOBILE_TOKENS.colors.panel,
    borderColor: MOBILE_TOKENS.colors.border,
    borderWidth: 1,
    borderRadius: MOBILE_TOKENS.radius.md,
    padding: MOBILE_TOKENS.spacing.md,
  },
  statusText: {
    color: MOBILE_TOKENS.colors.ink,
    fontSize: 12,
    flex: 1,
  },
  manualBox: {
    gap: MOBILE_TOKENS.spacing.sm,
  },
  input: {
    backgroundColor: MOBILE_TOKENS.colors.panel,
    borderColor: MOBILE_TOKENS.colors.border,
    borderWidth: 1,
    borderRadius: MOBILE_TOKENS.radius.md,
    color: MOBILE_TOKENS.colors.ink,
    paddingHorizontal: MOBILE_TOKENS.spacing.md,
    height: 46,
    fontSize: 13,
  },
});
