/**
 * Pruebas unitarias de `@tapkeypass/shared-types`: anti-phishing, catálogo y esquemas Zod.
 * Autor: Ing. Heri Espinosa
 */

import { describe, expect, it } from 'vitest';
import {
  CredentialEntrySchema,
  DEFAULT_KEM_SUITE,
  DecryptedChannelMessageSchema,
  PROTOCOL_VERSION,
  PairingQrPayloadSchema,
  evaluateDomainMatch,
  extractHostname,
  matchServiceByDomain,
} from '../index.js';

describe('Normalización de dominios y evaluación anti-phishing', () => {
  it('permite coincidencia exacta incluyendo equivalencia con prefijo www', () => {
    const result = evaluateDomainMatch('facebook.com', 'https://www.facebook.com/login');
    expect(result.level).toBe('exact');
    expect(result.isSafeForAutoInject).toBe(true);
  });

  it('permite subdominios legítimos bajo el mismo dominio registrable', () => {
    const result = evaluateDomainMatch('aws.amazon.com', 'https://signin.aws.amazon.com/oauth');
    expect(result.level).toBe('same_site');
    expect(result.isSafeForAutoInject).toBe(true);
  });

  it('bloquea dominios clonados estilo phishing (facebook.com.evil.net)', () => {
    const result = evaluateDomainMatch('facebook.com', 'https://facebook.com.evil.net/login');
    expect(result.level).toBe('mismatch');
    expect(result.isSafeForAutoInject).toBe(false);
  });

  it('bloquea dominios con sufijo público compuesto suplantado (.com.mx)', () => {
    const result = evaluateDomainMatch('banco.com.mx', 'https://banco.com.mx.phish.com.mx/auth');
    expect(result.level).toBe('mismatch');
    expect(result.isSafeForAutoInject).toBe(false);
  });

  it('rechaza esquemas peligrosos como javascript: o data:', () => {
    expect(extractHostname('javascript:alert(1)')).toBeNull();
    expect(extractHostname('data:text/html,<h1>phish</h1>')).toBeNull();
    expect(extractHostname('chrome://settings')).toBeNull();
  });
});

describe('Catálogo de servicios y validación Zod', () => {
  it('identifica automáticamente servicios populares por dominio', () => {
    expect(matchServiceByDomain('https://outlook.live.com/mail').key).toBe('outlook');
    expect(matchServiceByDomain('https://console.aws.amazon.com').key).toBe('aws');
    expect(matchServiceByDomain('https://github.com/login').key).toBe('github');
    expect(matchServiceByDomain('https://intranet.miempresa.io').key).toBe('custom');
  });

  it('valida correctamente una credencial estricta y rechaza favicons HTTP inseguros', () => {
    const now = new Date().toISOString();
    const valid = CredentialEntrySchema.safeParse({
      id: '550e8400-e29b-41d4-a716-446655440000',
      serviceName: 'GitHub',
      iconKey: 'github',
      accentColor: '#24292F',
      faviconUrl: 'https://github.com/favicon.ico',
      domain: 'github.com',
      username: 'heri@example.com',
      password: 'CorrectHorseBatteryStaple!2026',
      createdAt: now,
      updatedAt: now,
    });
    expect(valid.success).toBe(true);

    const insecureFavicon = CredentialEntrySchema.safeParse({
      id: '550e8400-e29b-41d4-a716-446655440000',
      serviceName: 'GitHub',
      iconKey: 'github',
      accentColor: '#24292F',
      faviconUrl: 'http://github.com/favicon.ico',
      domain: 'github.com',
      username: 'heri@example.com',
      password: 'CorrectHorseBatteryStaple!2026',
      createdAt: now,
      updatedAt: now,
    });
    expect(insecureFavicon.success).toBe(false);
  });

  it('valida payloads QR post-cuánticos y mensajes internos del canal E2EE', () => {
    const qrResult = PairingQrPayloadSchema.safeParse({
      v: PROTOCOL_VERSION,
      sid: '550e8400-e29b-41d4-a716-446655440001',
      relay: 'wss://relay.tapkeypass.dev/ws',
      x25519: 'A'.repeat(43),
      pqHash: 'B'.repeat(43),
      nonce: 'C'.repeat(22),
      exp: Date.now() + 90_000,
      alg: DEFAULT_KEM_SUITE,
    });
    expect(qrResult.success).toBe(true);

    const unknownSuite = PairingQrPayloadSchema.safeParse({
      v: PROTOCOL_VERSION,
      sid: '550e8400-e29b-41d4-a716-446655440001',
      relay: 'wss://relay.tapkeypass.dev/ws',
      x25519: 'A'.repeat(43),
      pqHash: 'B'.repeat(43),
      nonce: 'C'.repeat(22),
      exp: Date.now() + 90_000,
      alg: 'ML-KEM-512+X25519',
    });
    expect(unknownSuite.success).toBe(false);

    const injectMsg = DecryptedChannelMessageSchema.safeParse({
      kind: 'credential_inject',
      credentialId: '550e8400-e29b-41d4-a716-446655440002',
      serviceName: 'AWS',
      credentialDomain: 'aws.amazon.com',
      targetOrigin: 'https://signin.aws.amazon.com',
      username: 'admin@tapkeypass.dev',
      password: 'UltraSecurePassword#99',
      sentAt: Date.now(),
    });
    expect(injectMsg.success).toBe(true);
  });
});
