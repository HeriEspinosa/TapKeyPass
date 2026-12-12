/**
 * Molécula: selector segmentado del tipo de elemento a crear
 * (credencial web, nota segura o secreto de API).
 * Autor: Ing. Heri Espinosa
 */

import type { VaultItemType } from '@tapkeypass/shared-types';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../common/hooks/use-app-theme.js';
import { type MobileTheme } from '../../common/tokens.js';

interface ItemTypeSwitchProps {
  readonly value: VaultItemType;
  readonly options: readonly { readonly type: VaultItemType; readonly label: string }[];
  readonly onChange: (type: VaultItemType) => void;
  readonly accessibilityLabel: string;
}

export const ItemTypeSwitch: React.FC<ItemTypeSwitchProps> = ({ value, options, onChange, accessibilityLabel }) => {
  const styles = useThemedStyles(createStyles);
  return (
    <View accessibilityRole="tablist" accessibilityLabel={accessibilityLabel} style={styles.track}>
      {options.map((option) => {
        const selected = option.type === value;
        return (
          <Pressable
            key={option.type}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.type)}
            style={[styles.segment, selected && styles.segmentSelected]}
          >
            <Text style={[styles.label, selected && styles.labelSelected]} numberOfLines={1}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
};

const createStyles = (theme: MobileTheme) =>
  StyleSheet.create({
    track: {
      flexDirection: 'row',
      padding: 4,
      gap: 4,
      borderRadius: theme.radius.md,
      backgroundColor: theme.colors.panel,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    segment: {
      flex: 1,
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: theme.radius.sm,
      paddingHorizontal: 6,
    },
    segmentSelected: {
      backgroundColor: theme.colors.brand,
    },
    label: {
      fontFamily: theme.fonts.semibold,
      color: theme.colors.ink,
      fontSize: 13,
    },
    labelSelected: {
      color: theme.colors.onBrand,
    },
  });
