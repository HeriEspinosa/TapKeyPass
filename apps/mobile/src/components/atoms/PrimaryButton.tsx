/**
 * Átomo de botón táctil accesible (altura mínima 48 px — WCAG AA) con respuesta háptica.
 * Autor: Ing. Heri Espinosa
 */

import * as Haptics from 'expo-haptics';
import React, { useCallback } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { MOBILE_TOKENS } from '../../common/tokens.js';

type Variant = 'primary' | 'secondary' | 'danger';

interface PrimaryButtonProps {
  readonly label: string;
  readonly onPress: () => void;
  readonly variant?: Variant;
  readonly disabled?: boolean;
}

export const PrimaryButton: React.FC<PrimaryButtonProps> = React.memo(
  ({ label, onPress, variant = 'primary', disabled = false }) => {
    const handlePress = useCallback(() => {
      void Haptics.selectionAsync();
      onPress();
    }, [onPress]);

    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        disabled={disabled}
        onPress={handlePress}
        style={({ pressed }) => [
          styles.base,
          variant === 'primary' && styles.primary,
          variant === 'secondary' && styles.secondary,
          variant === 'danger' && styles.danger,
          pressed && styles.pressed,
          disabled && styles.disabled,
        ]}
      >
        <Text style={styles.label}>{label}</Text>
      </Pressable>
    );
  },
);

PrimaryButton.displayName = 'PrimaryButton';

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    borderRadius: MOBILE_TOKENS.radius.md,
    paddingHorizontal: MOBILE_TOKENS.spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  primary: {
    backgroundColor: MOBILE_TOKENS.colors.brand,
    borderColor: MOBILE_TOKENS.colors.brand,
  },
  secondary: {
    backgroundColor: MOBILE_TOKENS.colors.panelElevated,
    borderColor: MOBILE_TOKENS.colors.border,
  },
  danger: {
    backgroundColor: MOBILE_TOKENS.colors.danger,
    borderColor: MOBILE_TOKENS.colors.danger,
  },
  pressed: {
    opacity: 0.85,
  },
  disabled: {
    opacity: 0.45,
  },
  label: {
    color: MOBILE_TOKENS.colors.ink,
    fontSize: 15,
    fontWeight: '700',
  },
});
