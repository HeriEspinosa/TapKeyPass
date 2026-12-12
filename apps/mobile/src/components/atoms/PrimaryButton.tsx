/**
 * Átomo de botón táctil accesible (altura mínima 48 px — WCAG AA) con respuesta háptica.
 * Autor: Ing. Heri Espinosa
 */

import * as Haptics from 'expo-haptics';
import React, { useCallback } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useThemedStyles } from '../../common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../common/tokens.js';

type Variant = 'primary' | 'secondary' | 'danger';

interface PrimaryButtonProps {
  readonly label: string;
  readonly onPress: () => void;
  readonly variant?: Variant;
  readonly disabled?: boolean;
}

export const PrimaryButton: React.FC<PrimaryButtonProps> = React.memo(
  ({ label, onPress, variant = 'primary', disabled = false }) => {
    const styles = useThemedStyles(createStyles);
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
        <Text
          style={[
            styles.label,
            variant === 'primary' && styles.labelOnBrand,
            variant === 'danger' && styles.labelOnDanger,
          ]}
        >
          {label}
        </Text>
      </Pressable>
    );
  },
);

PrimaryButton.displayName = 'PrimaryButton';

const createStyles = (theme: MobileTheme) =>
  StyleSheet.create({
  base: {
    minHeight: Math.max(48, theme.touchTarget),
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  primary: {
    backgroundColor: theme.colors.brand,
    borderColor: theme.colors.brand,
  },
  secondary: {
    backgroundColor: theme.colors.panelElevated,
    borderColor: theme.colors.border,
  },
  danger: {
    backgroundColor: theme.colors.danger,
    borderColor: theme.colors.danger,
  },
  pressed: {
    opacity: 0.85,
  },
  disabled: {
    opacity: 0.45,
  },
  label: {
    fontFamily: theme.fonts.bold,
    color: theme.colors.ink,
    fontSize: 15,
  },
  labelOnBrand: {
    color: theme.colors.onBrand,
  },
  labelOnDanger: {
    color: theme.colors.onDanger,
  },
});
