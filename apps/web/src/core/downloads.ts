/**
 * Plataformas de TapKeyPass y su estado de distribución.
 * Autor: Ing. Heri Espinosa
 *
 * Ninguna está todavía en una tienda (eso llega en la Fase 8). Hoy todas se compilan desde el
 * código fuente; el sitio lo dice tal cual y muestra los comandos.
 */

export const PLATFORM_IDS = ['chrome', 'edge', 'firefox', 'android', 'ios'] as const;
export type PlatformId = (typeof PLATFORM_IDS)[number];

export type PlatformKind = 'browser' | 'phone';
export type DistributionStatus = 'buildFromSource' | 'inStore';

export interface Platform {
  readonly id: PlatformId;
  readonly kind: PlatformKind;
  readonly status: DistributionStatus;
}

export const PLATFORMS: readonly Platform[] = [
  { id: 'chrome', kind: 'browser', status: 'buildFromSource' },
  { id: 'edge', kind: 'browser', status: 'buildFromSource' },
  { id: 'firefox', kind: 'browser', status: 'buildFromSource' },
  { id: 'android', kind: 'phone', status: 'buildFromSource' },
  { id: 'ios', kind: 'phone', status: 'buildFromSource' },
];

/** Comandos reales del monorepo (no se traducen). */
export const BUILD_COMMANDS = {
  install: 'pnpm install',
  extension: 'pnpm --filter @tapkeypass/extension build',
  firefox: 'pnpm --filter @tapkeypass/extension build:firefox',
  mobile: 'pnpm dev:mobile',
  relay: 'pnpm dev:relay',
} as const;
