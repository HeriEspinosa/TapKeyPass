/**
 * Catálogo predefinido de servicios populares para TapKeyPass.
 * Autor: Ing. Heri Espinosa
 *
 * Permite asignar íconos vectoriales, paletas de marca y coincidencia automática de dominios
 * sin realizar peticiones externas que puedan revelar qué servicios guarda el usuario.
 */

import { extractHostname, extractRegistrableDomain } from '../common/domain.js';

export type ServiceIconKey =
  | 'facebook'
  | 'outlook'
  | 'hotmail'
  | 'aws'
  | 'google'
  | 'github'
  | 'microsoft'
  | 'apple'
  | 'netflix'
  | 'spotify'
  | 'discord'
  | 'slack'
  | 'linkedin'
  | 'notion'
  | 'stripe'
  | 'cloudflare'
  | 'x'
  | 'instagram'
  | 'paypal'
  | 'custom';

export interface ServicePreset {
  readonly key: ServiceIconKey;
  readonly displayName: string;
  readonly defaultDomain: string;
  readonly aliases: readonly string[];
  readonly accentColor: string;
  readonly badgeText: string;
  /**
   * `true` si el servicio ofrece segundo factor TOTP (RFC 6238). Alimenta el panel de salud:
   * una cuenta de un servicio con 2FA disponible y sin TOTP guardado se marca como mejorable.
   */
  readonly supports2fa: boolean;
}

export const SERVICE_CATALOG: readonly ServicePreset[] = [
  {
    key: 'google',
    displayName: 'Google',
    defaultDomain: 'accounts.google.com',
    aliases: ['google.com', 'gmail.com', 'youtube.com'],
    accentColor: '#4285F4',
    badgeText: 'G',
    supports2fa: true,
  },
  {
    key: 'aws',
    displayName: 'Amazon Web Services (AWS)',
    defaultDomain: 'signin.aws.amazon.com',
    aliases: ['aws.amazon.com', 'console.aws.amazon.com', 'amazon.com'],
    accentColor: '#FF9900',
    badgeText: 'AWS',
    supports2fa: true,
  },
  {
    key: 'github',
    displayName: 'GitHub',
    defaultDomain: 'github.com',
    aliases: ['github.com'],
    accentColor: '#24292F',
    badgeText: 'GH',
    supports2fa: true,
  },
  {
    key: 'facebook',
    displayName: 'Facebook',
    defaultDomain: 'facebook.com',
    aliases: ['facebook.com', 'fb.com', 'messenger.com'],
    accentColor: '#1877F2',
    badgeText: 'f',
    supports2fa: true,
  },
  {
    key: 'outlook',
    displayName: 'Outlook',
    defaultDomain: 'outlook.live.com',
    aliases: ['outlook.com', 'outlook.live.com', 'outlook.office.com'],
    accentColor: '#0078D4',
    badgeText: 'O',
    supports2fa: true,
  },
  {
    key: 'hotmail',
    displayName: 'Hotmail',
    defaultDomain: 'login.live.com',
    aliases: ['hotmail.com', 'live.com'],
    accentColor: '#0F6CBD',
    badgeText: 'H',
    supports2fa: true,
  },
  {
    key: 'microsoft',
    displayName: 'Microsoft',
    defaultDomain: 'login.microsoftonline.com',
    aliases: ['microsoft.com', 'microsoftonline.com', 'office.com'],
    accentColor: '#00A4EF',
    badgeText: 'MS',
    supports2fa: true,
  },
  {
    key: 'apple',
    displayName: 'Apple ID',
    defaultDomain: 'appleid.apple.com',
    aliases: ['apple.com', 'icloud.com'],
    accentColor: '#1D1D1F',
    badgeText: 'AP',
    supports2fa: true,
  },
  {
    key: 'cloudflare',
    displayName: 'Cloudflare',
    defaultDomain: 'dash.cloudflare.com',
    aliases: ['cloudflare.com'],
    accentColor: '#F38020',
    badgeText: 'CF',
    supports2fa: true,
  },
  {
    key: 'stripe',
    displayName: 'Stripe',
    defaultDomain: 'dashboard.stripe.com',
    aliases: ['stripe.com'],
    accentColor: '#635BFF',
    badgeText: 'S',
    supports2fa: true,
  },
  {
    key: 'slack',
    displayName: 'Slack',
    defaultDomain: 'slack.com',
    aliases: ['slack.com'],
    accentColor: '#4A154B',
    badgeText: 'SL',
    supports2fa: true,
  },
  {
    key: 'discord',
    displayName: 'Discord',
    defaultDomain: 'discord.com',
    aliases: ['discord.com', 'discordapp.com'],
    accentColor: '#5865F2',
    badgeText: 'DC',
    supports2fa: true,
  },
  {
    key: 'linkedin',
    displayName: 'LinkedIn',
    defaultDomain: 'linkedin.com',
    aliases: ['linkedin.com'],
    accentColor: '#0A66C2',
    badgeText: 'in',
    supports2fa: true,
  },
  {
    key: 'notion',
    displayName: 'Notion',
    defaultDomain: 'notion.so',
    aliases: ['notion.so', 'notion.site'],
    accentColor: '#191919',
    badgeText: 'N',
    supports2fa: true,
  },
  {
    key: 'netflix',
    displayName: 'Netflix',
    defaultDomain: 'netflix.com',
    aliases: ['netflix.com'],
    accentColor: '#E50914',
    badgeText: 'NF',
    supports2fa: false,
  },
  {
    key: 'spotify',
    displayName: 'Spotify',
    defaultDomain: 'accounts.spotify.com',
    aliases: ['spotify.com'],
    accentColor: '#1DB954',
    badgeText: 'SP',
    supports2fa: false,
  },
  {
    key: 'x',
    displayName: 'X (Twitter)',
    defaultDomain: 'x.com',
    aliases: ['x.com', 'twitter.com'],
    accentColor: '#0F1419',
    badgeText: 'X',
    supports2fa: true,
  },
  {
    key: 'instagram',
    displayName: 'Instagram',
    defaultDomain: 'instagram.com',
    aliases: ['instagram.com'],
    accentColor: '#E1306C',
    badgeText: 'IG',
    supports2fa: true,
  },
  {
    key: 'paypal',
    displayName: 'PayPal',
    defaultDomain: 'paypal.com',
    aliases: ['paypal.com'],
    accentColor: '#003087',
    badgeText: 'PP',
    supports2fa: true,
  },
  {
    key: 'custom',
    displayName: 'Servicio Personalizado',
    defaultDomain: '',
    aliases: [],
    accentColor: '#0D9488',
    badgeText: 'TK',
    supports2fa: false,
  },
] as const;

export const SERVICE_ICON_KEYS = SERVICE_CATALOG.map((item) => item.key) as [
  ServiceIconKey,
  ...ServiceIconKey[],
];

/**
 * Busca el preset de marca más adecuado para un dominio o URL determinada.
 */
export function matchServiceByDomain(domainOrUrl: string): ServicePreset {
  const host = extractHostname(domainOrUrl);
  const registrable = extractRegistrableDomain(host);

  if (host && registrable) {
    for (const preset of SERVICE_CATALOG) {
      if (preset.key === 'custom') {
        continue;
      }
      const matches = preset.aliases.some((alias) => {
        const aliasHost = extractHostname(alias);
        const aliasSite = extractRegistrableDomain(aliasHost);
        return aliasHost === host || aliasSite === registrable;
      });
      if (matches) {
        return preset;
      }
    }
  }

  return SERVICE_CATALOG[SERVICE_CATALOG.length - 1] as ServicePreset;
}

/**
 * Obtiene un preset de servicio por su identificador canónico.
 */
export function getServicePresetByKey(key: ServiceIconKey): ServicePreset {
  const found = SERVICE_CATALOG.find((item) => item.key === key);
  return found ?? (SERVICE_CATALOG[SERVICE_CATALOG.length - 1] as ServicePreset);
}
