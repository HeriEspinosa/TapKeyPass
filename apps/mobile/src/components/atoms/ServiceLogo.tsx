/**
 * Átomo de logotipo vectorial SVG para servicios populares (Google, AWS, GitHub, Facebook, Outlook, etc.).
 * Autor: Ing. Heri Espinosa
 *
 * Evita peticiones de red para descargar favicons por defecto, protegiendo la privacidad
 * de las cuentas almacenadas en la bóveda.
 */

import { getServicePresetByKey, type ServiceIconKey } from '@tapkeypass/shared-types';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Rect, Text as SvgText } from 'react-native-svg';

interface ServiceLogoProps {
  readonly iconKey: ServiceIconKey;
  readonly accentColor?: string;
  readonly size?: number;
}

export const ServiceLogo: React.FC<ServiceLogoProps> = React.memo(
  ({ iconKey, accentColor, size = 44 }) => {
    const preset = getServicePresetByKey(iconKey);
    const fill = accentColor ?? preset.accentColor;

    return (
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={preset.displayName}
        style={[styles.container, { width: size, height: size, borderRadius: size * 0.28 }]}
      >
        <Svg width={size} height={size} viewBox="0 0 48 48">
          <Rect x="0" y="0" width="48" height="48" rx="13" fill={fill} />
          {iconKey === 'aws' ? (
            <>
              <SvgText
                x="24"
                y="26"
                fill="#0B1120"
                fontSize="13"
                fontWeight="800"
                textAnchor="middle"
              >
                AWS
              </SvgText>
              <Path
                d="M12 32 C19 37 29 37 36 32"
                stroke="#0B1120"
                strokeWidth="2.8"
                strokeLinecap="round"
                fill="none"
              />
            </>
          ) : iconKey === 'github' ? (
            <>
              <Circle cx="24" cy="24" r="13" fill="#F8FAFC" />
              <Path
                d="M19 31 C19 27 21 26 24 26 C27 26 29 27 29 31"
                stroke="#24292F"
                strokeWidth="3"
                strokeLinecap="round"
                fill="none"
              />
              <Circle cx="20" cy="21" r="2" fill="#24292F" />
              <Circle cx="28" cy="21" r="2" fill="#24292F" />
            </>
          ) : iconKey === 'outlook' || iconKey === 'hotmail' ? (
            <>
              <Rect x="10" y="13" width="28" height="22" rx="4" fill="#FFFFFF" fillOpacity={0.95} />
              <Path
                d="M11 15 L24 25 L37 15"
                stroke={fill}
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </>
          ) : (
            <SvgText
              x="24"
              y="30"
              fill="#FFFFFF"
              fontSize={preset.badgeText.length > 2 ? '13' : '18'}
              fontWeight="800"
              textAnchor="middle"
            >
              {preset.badgeText}
            </SvgText>
          )}
        </Svg>
      </View>
    );
  },
);

ServiceLogo.displayName = 'ServiceLogo';

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
