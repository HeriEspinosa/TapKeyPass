/**
 * Afirmaciones verificables del sitio.
 * Autor: Ing. Heri Espinosa
 *
 * Regla del proyecto: el sitio solo afirma lo que el código y las pruebas demuestran. Cada
 * afirmación declara aquí sus evidencias, que son rutas del repositorio (código y pruebas). La
 * prueba `claims.test.ts` falla si alguna ruta deja de existir, así una afirmación no puede
 * quedar huérfana sin que el build lo note. La página de Seguridad muestra estas rutas para que
 * cualquiera pueda revisarlas.
 */

export const CLAIM_IDS = [
  'passwordsStayOnPhone',
  'hybridChannel',
  'relayTamperDetected',
  'deviceIdentity',
  'workspaceKeys',
  'opaqueMailbox',
  'phishingCheck',
  'passkeysVerified',
  'breachPrivacy',
  'recoveryCode',
  'noCookies',
  'accessibleBrand',
  'auditChain',
] as const;
export type ClaimId = (typeof CLAIM_IDS)[number];

export interface Claim {
  readonly id: ClaimId;
  /** Rutas relativas a la raíz del monorepo. */
  readonly evidence: readonly string[];
}

export const CLAIMS: readonly Claim[] = [
  {
    id: 'passwordsStayOnPhone',
    evidence: [
      'apps/extension/src/infrastructure/sw/injection-controller.ts',
      'apps/extension/src/tests/dom-injection.test.ts',
      'e2e/extension-mv3.spec.ts',
    ],
  },
  {
    id: 'hybridChannel',
    evidence: ['packages/shared-crypto/src/core/hybrid-kem.ts', 'packages/shared-crypto/src/tests/shared-crypto.test.ts'],
  },
  {
    id: 'relayTamperDetected',
    evidence: [
      'packages/shared-crypto/src/protocol/session-engine.ts',
      'packages/shared-crypto/src/tests/shared-crypto.test.ts',
    ],
  },
  {
    id: 'deviceIdentity',
    evidence: ['packages/shared-crypto/src/core/identity.ts', 'packages/shared-crypto/src/tests/device-identity.test.ts'],
  },
  {
    id: 'workspaceKeys',
    evidence: [
      'packages/shared-crypto/src/protocol/vault-v2-cipher.ts',
      'packages/shared-crypto/src/tests/vault-v2-cipher.test.ts',
    ],
  },
  {
    id: 'opaqueMailbox',
    evidence: [
      'packages/shared-crypto/src/protocol/sealed-envelope.ts',
      'packages/shared-crypto/src/tests/mailbox-crypto.test.ts',
      'apps/relay-server/src/tests/mailbox-memory.test.ts',
    ],
  },
  {
    id: 'phishingCheck',
    evidence: ['packages/shared-types/src/common/domain.ts', 'packages/shared-types/src/tests/shared-types.test.ts'],
  },
  {
    id: 'passkeysVerified',
    evidence: [
      'packages/shared-crypto/src/protocol/webauthn-authenticator.ts',
      'packages/shared-crypto/src/tests/webauthn-authenticator.test.ts',
      'e2e/extension-mv3.spec.ts',
    ],
  },
  {
    id: 'breachPrivacy',
    evidence: ['packages/shared-crypto/src/core/password-range.ts', 'apps/mobile/src/tests/vault-v2.test.ts'],
  },
  {
    id: 'recoveryCode',
    evidence: ['packages/shared-crypto/src/protocol/recovery-kit.ts', 'apps/mobile/src/tests/recovery.test.ts'],
  },
  {
    id: 'noCookies',
    evidence: ['apps/web/src/common/i18n/routing.ts', 'e2e/web-site.spec.ts'],
  },
  {
    id: 'accessibleBrand',
    evidence: ['packages/design-tokens/src/tests/design-tokens.test.ts', 'e2e/web-site.spec.ts'],
  },
  {
    id: 'auditChain',
    evidence: [
      'apps/relay-server/src/core/organization/audit-chain.ts',
      'apps/relay-server/src/tests/organizations.test.ts',
      'apps/relay-server/src/tests/support/organization-suite.ts',
      // Fase 7c: la misma verificación fuera del relay (consola y testigo del teléfono).
      'packages/shared-crypto/src/protocol/audit-chain.ts',
      'packages/shared-crypto/src/tests/audit-chain.test.ts',
      'apps/console/src/core/audit-report.ts',
      'apps/mobile/src/core/audit-witness.ts',
    ],
  },
];
