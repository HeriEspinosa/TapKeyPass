/**
 * Codificador y decodificador compacto del código QR de emparejamiento efímero PQ-E2EE.
 * Autor: Ing. Heri Espinosa
 *
 * Formato compacto: `tkp://pair?v=2&sid=...&r=...&x=...&p=...&n=...&e=...&a=<suite>` (~250 caracteres,
 * QR Versión 8 para lectura instantánea en cámara móvil incluso con poca luz),
 * manteniendo además compatibilidad de lectura con el formato heredado `tkp://pair?d=<base64url>`.
 *
 * El parámetro `a` fija la suite KEM híbrida elegida por la extensión; el móvil rechaza cualquier
 * oferta que intente negociar una suite distinta (protección anti-downgrade).
 */

import {
  PAIRING_URI_PREFIX,
  PROTOCOL_VERSION,
  PairingExpiredError,
  PairingQrPayloadSchema,
  SECURITY_LIMITS,
  ValidationError,
  type PairingQrPayload,
} from '@tapkeypass/shared-types';
import { bytesToUtf8, decodeBase64Url, encodeBase64Url } from '../core/bytes.js';
import type { ExtensionHybridKeyPair } from '../core/hybrid-kem.js';

const COMPACT_QR_BASE = 'tkp://pair?';

export interface CreatePairingQrOptions {
  readonly sessionId: string;
  readonly relayUrl: string;
  readonly keyPair: ExtensionHybridKeyPair;
  readonly ttlMs?: number;
  readonly nowMs?: number;
}

/**
 * Construye el payload y la URI compacta lista para renderizar como código QR offline.
 */
export function createPairingQrData(options: CreatePairingQrOptions): {
  readonly payload: PairingQrPayload;
  readonly uri: string;
} {
  const nowMs = options.nowMs ?? Date.now();
  const ttlMs = Math.min(
    options.ttlMs ?? SECURITY_LIMITS.PAIRING_QR_TTL_MS,
    SECURITY_LIMITS.PAIRING_QR_MAX_TTL_MS,
  );

  const payload: PairingQrPayload = {
    v: PROTOCOL_VERSION,
    sid: options.sessionId,
    relay: options.relayUrl,
    x25519: encodeBase64Url(options.keyPair.x25519PublicKey),
    pqHash: encodeBase64Url(options.keyPair.pqPubKeyHash),
    nonce: encodeBase64Url(options.keyPair.pairingNonce),
    exp: nowMs + ttlMs,
    alg: options.keyPair.suite,
  };

  const parsed = PairingQrPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    throw new ValidationError('No fue posible construir un payload QR válido.');
  }

  const params = new URLSearchParams({
    v: String(parsed.data.v),
    sid: parsed.data.sid,
    r: parsed.data.relay,
    x: parsed.data.x25519,
    p: parsed.data.pqHash,
    n: parsed.data.nonce,
    e: String(parsed.data.exp),
    a: parsed.data.alg,
  });

  return {
    payload: parsed.data,
    uri: `${COMPACT_QR_BASE}${params.toString()}`,
  };
}

/**
 * Analiza, valida con Zod y verifica la expiración temporal de un código QR escaneado.
 */
export function parsePairingQrUri(rawUri: string, nowMs: number = Date.now()): PairingQrPayload {
  const trimmed = rawUri.trim();
  if (!trimmed.startsWith(COMPACT_QR_BASE)) {
    throw new ValidationError('El código QR escaneado no corresponde a un enlace TapKeyPass válido.');
  }
  if (trimmed.length > 2_048) {
    throw new ValidationError('Tamaño de carga útil del código QR fuera de rango.');
  }

  let candidate: unknown;

  if (trimmed.startsWith(PAIRING_URI_PREFIX)) {
    const encodedPayload = trimmed.slice(PAIRING_URI_PREFIX.length);
    try {
      const jsonText = bytesToUtf8(decodeBase64Url(encodedPayload));
      candidate = JSON.parse(jsonText);
    } catch {
      throw new ValidationError('El contenido del código QR no pudo decodificarse como JSON válido.');
    }
  } else {
    const params = new URLSearchParams(trimmed.slice(COMPACT_QR_BASE.length));
    const versionNum = Number(params.get('v'));
    const expNum = Number(params.get('e'));
    candidate = {
      v: versionNum,
      sid: params.get('sid') ?? '',
      relay: params.get('r') ?? '',
      x25519: params.get('x') ?? '',
      pqHash: params.get('p') ?? '',
      nonce: params.get('n') ?? '',
      exp: expNum,
      alg: params.get('a') ?? '',
    };
  }

  const validated = PairingQrPayloadSchema.safeParse(candidate);
  if (!validated.success) {
    throw new ValidationError('La estructura del código QR no cumple el esquema de seguridad.');
  }

  const payload = validated.data;
  if (payload.exp <= nowMs) {
    throw new PairingExpiredError(
      'El código QR de emparejamiento ha expirado. Genera uno nuevo en la extensión.',
    );
  }

  if (payload.exp - nowMs > SECURITY_LIMITS.PAIRING_QR_MAX_TTL_MS + SECURITY_LIMITS.MAX_CLOCK_SKEW_MS) {
    throw new ValidationError(
      'El código QR declara una expiración excesivamente larga y fue rechazado por política de seguridad.',
    );
  }

  return payload;
}
