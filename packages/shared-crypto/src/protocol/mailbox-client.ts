/**
 * Cliente del buzón cifrado para cualquier dispositivo (teléfono o extensión).
 * Autor: Ing. Heri Espinosa
 *
 * Reúne la lógica que comparten ambas apps; cada una aporta sus adaptadores:
 * - `MailboxApi`: transporte HTTP hacia el relay (valida con Zod cada respuesta).
 * - `PrekeySeedStore`: custodia de las semillas de prekey (Keychain/Keystore o almacenamiento
 *   cifrado con `CryptoKey` no extraíble en la extensión).
 * - `signer`: identidad híbrida del dispositivo.
 *
 * Responsabilidades:
 * 1. Registrar el dispositivo en cada relay (idempotente) y rotar la prekey antes de que caduque,
 *    conservando solo la anterior (para sobres en vuelo).
 * 2. Obtener y renovar el token de acceso (reto firmado).
 * 3. Enviar una revocación sellada hacia un dispositivo de confianza.
 * 4. Recoger el buzón: abrir cada sobre SOLO si lo firma un dispositivo de confianza conocido,
 *    devolver las revocaciones válidas y confirmar (borrar) todos los sobres procesados.
 */

import {
  MAILBOX,
  TrustRevocationPayloadSchema,
  type AuthenticateRequest,
  type AuthenticateResponse,
  type ChallengeResponse,
  type DeviceIdentityPublic,
  type DevicePlatform,
  type DeviceRegistrationRequest,
  type PendingItem,
  type PrekeyLookupResponse,
  type RecoveryBackup,
  type RecoveryLocator,
  type SealedEnvelope,
} from '@tapkeypass/shared-types';
import { z } from 'zod';
import { decodeBase64Url, encodeBase64Url, zeroize } from '../core/bytes.js';
import type { HandshakeSigner } from './handshake-auth.js';
import { derivePrekeyMaterial, generatePrekeySeed, signKemPrekey, type KemPrekeySecret } from './kem-prekey.js';
import { signChallenge, signRegistration } from './mailbox-auth.js';
import { openEnvelope, sealEnvelope } from './sealed-envelope.js';

/** API HTTP del buzón del relay. `origin` es el origen HTTP (`https://relay...`). */
export interface MailboxApi {
  register: (origin: string, request: DeviceRegistrationRequest) => Promise<void>;
  challenge: (origin: string, deviceId: string) => Promise<ChallengeResponse>;
  authenticate: (origin: string, request: AuthenticateRequest) => Promise<AuthenticateResponse>;
  lookupPrekey: (origin: string, token: string, deviceId: string) => Promise<PrekeyLookupResponse>;
  deposit: (origin: string, token: string, envelope: SealedEnvelope) => Promise<void>;
  fetchPending: (origin: string, token: string) => Promise<PendingItem[]>;
  acknowledge: (origin: string, token: string, ids: readonly string[]) => Promise<void>;
  setPushToken: (origin: string, token: string, pushToken: string | null) => Promise<void>;
  putRecovery: (origin: string, locator: RecoveryLocator, backup: RecoveryBackup) => Promise<void>;
  fetchRecovery: (origin: string, locator: RecoveryLocator) => Promise<RecoveryBackup>;
  deleteRecovery: (origin: string, locator: RecoveryLocator) => Promise<void>;
}

const StoredSeedSchema = z.object({ seedB64: z.string().length(43), issuedAt: z.number().int().positive() });

export const StoredPrekeySeedsSchema = z.object({
  v: z.literal(1),
  current: StoredSeedSchema,
  previous: StoredSeedSchema.optional(),
});
export type StoredPrekeySeeds = z.infer<typeof StoredPrekeySeedsSchema>;

export interface PrekeySeedStore {
  load: () => Promise<StoredPrekeySeeds | null>;
  save: (seeds: StoredPrekeySeeds) => Promise<void>;
}

/** Remitente conocido: dispositivo de confianza con su identidad guardada localmente. */
export interface KnownPeer {
  readonly deviceId: string;
  readonly identity: DeviceIdentityPublic;
}

export interface MailboxDeviceClientDeps {
  readonly api: MailboxApi;
  readonly seeds: PrekeySeedStore;
  readonly signer: () => Promise<HandshakeSigner>;
  readonly platform: DevicePlatform;
  readonly now?: () => number;
}

export interface InboxResult {
  /** Dispositivos de confianza que pidieron romper el vínculo. */
  readonly revokedBy: readonly string[];
  /** Sobres descartados (remitente desconocido, firma inválida o contenido corrupto). */
  readonly discarded: number;
}

/** La prekey se renueva una semana antes de caducar. */
const PREKEY_ROTATE_BEFORE_MS = 7 * 86_400_000;
/** El token se renueva un minuto antes de caducar. */
const TOKEN_REFRESH_MARGIN_MS = 60_000;

export class MailboxDeviceClient {
  private readonly deps: MailboxDeviceClientDeps;
  private readonly registeredPrekeyByOrigin = new Map<string, string>();
  private readonly tokenByOrigin = new Map<string, AuthenticateResponse>();

  public constructor(deps: MailboxDeviceClientDeps) {
    this.deps = deps;
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now();
  }

  /** Registra (o actualiza) este dispositivo en el relay con su prekey vigente. */
  public async ensureRegistered(origin: string): Promise<void> {
    const seeds = await this.currentSeeds();
    const material = derivePrekeyMaterial(decodeBase64Url(seeds.current.seedB64));
    try {
      if (this.registeredPrekeyByOrigin.get(origin) === material.prekeyId) {
        return;
      }
      const signer = await this.deps.signer();
      const prekey = signKemPrekey(material, signer.identity, seeds.current.issuedAt);
      await this.deps.api.register(
        origin,
        signRegistration(
          {
            deviceId: signer.deviceId,
            platform: this.deps.platform,
            identity: signer.identity.publicIdentity,
            prekey,
            requestedAt: this.now(),
          },
          signer.identity,
        ),
      );
      this.registeredPrekeyByOrigin.set(origin, material.prekeyId);
    } finally {
      material.secret.zeroize();
    }
  }

  /** Token vigente para ese relay (lo renueva con un reto firmado si hace falta). */
  public async accessToken(origin: string): Promise<string> {
    const cached = this.tokenByOrigin.get(origin);
    if (cached && cached.expiresAt - TOKEN_REFRESH_MARGIN_MS > this.now()) {
      return cached.token;
    }
    await this.ensureRegistered(origin);
    const signer = await this.deps.signer();
    const challenge = await this.deps.api.challenge(origin, signer.deviceId);
    const response = await this.deps.api.authenticate(origin, {
      deviceId: signer.deviceId,
      challengeId: challenge.challengeId,
      signature: signChallenge(challenge.challengeId, challenge.nonceB64, signer.deviceId, signer.identity),
    });
    this.tokenByOrigin.set(origin, response);
    return response.token;
  }

  /**
   * Deja en el buzón del otro dispositivo un aviso sellado de que este vínculo se rompió.
   * Usa la identidad del destinatario que ya conocemos, nunca la que diga el relay.
   */
  public async sendRevocation(origin: string, peer: KnownPeer): Promise<void> {
    const token = await this.accessToken(origin);
    const signer = await this.deps.signer();
    const lookup = await this.deps.api.lookupPrekey(origin, token, peer.deviceId);
    const nowMs = this.now();
    const envelope = sealEnvelope({
      kind: 'trust_revocation',
      payload: { kind: 'trust_revocation', revokedDeviceId: signer.deviceId, revokedAt: nowMs },
      senderDeviceId: signer.deviceId,
      sender: signer.identity,
      recipientDeviceId: peer.deviceId,
      recipientIdentity: peer.identity,
      recipientPrekey: lookup.prekey,
      nowMs,
    });
    await this.deps.api.deposit(origin, token, envelope);
  }

  /** Activa (token) o desactiva (`null`) los avisos push en ese relay. */
  public async setPushToken(origin: string, pushToken: string | null): Promise<void> {
    await this.deps.api.setPushToken(origin, await this.accessToken(origin), pushToken);
  }

  /**
   * Recoge y procesa el buzón. Solo acepta sobres firmados por `knownPeers`; el resto se
   * descarta. Todos los sobres procesados se confirman para liberar la cuota.
   */
  public async processInbox(origin: string, knownPeers: readonly KnownPeer[]): Promise<InboxResult> {
    const token = await this.accessToken(origin);
    const items = await this.deps.api.fetchPending(origin, token);
    if (items.length === 0) {
      return { revokedBy: [], discarded: 0 };
    }
    const signer = await this.deps.signer();
    const seeds = await this.currentSeeds();
    const secrets = [seeds.current, seeds.previous]
      .filter((seed): seed is z.infer<typeof StoredSeedSchema> => seed !== undefined)
      .map((seed) => derivePrekeyMaterial(decodeBase64Url(seed.seedB64)).secret);
    const findPrekeySecret = (prekeyId: string): KemPrekeySecret | null =>
      secrets.find((secret) => secret.prekeyId === prekeyId) ?? null;

    const revokedBy = new Set<string>();
    let discarded = 0;
    try {
      for (const item of items) {
        const peer = knownPeers.find((candidate) => candidate.deviceId === item.envelope.senderDeviceId);
        if (!peer) {
          discarded += 1;
          continue;
        }
        try {
          const opened = openEnvelope({
            envelope: item.envelope,
            expectedRecipientDeviceId: signer.deviceId,
            senderIdentity: peer.identity,
            findPrekeySecret,
            payloadSchema: TrustRevocationPayloadSchema,
            nowMs: this.now(),
          });
          // Un dispositivo solo puede revocar SU PROPIO vínculo con nosotros.
          if (opened.payload.revokedDeviceId === peer.deviceId) {
            revokedBy.add(peer.deviceId);
          } else {
            discarded += 1;
          }
        } catch {
          discarded += 1;
        }
      }
      await this.deps.api.acknowledge(
        origin,
        token,
        items.map((item) => item.id),
      );
    } finally {
      for (const secret of secrets) {
        secret.zeroize();
      }
    }
    return { revokedBy: Array.from(revokedBy), discarded };
  }

  /** Semillas vigentes; genera la primera o rota si la actual está por caducar. */
  private async currentSeeds(): Promise<StoredPrekeySeeds> {
    const stored = await this.deps.seeds.load();
    const nowMs = this.now();
    if (stored && stored.current.issuedAt + MAILBOX.PREKEY_TTL_MS - PREKEY_ROTATE_BEFORE_MS > nowMs) {
      return stored;
    }
    const seed = generatePrekeySeed();
    try {
      const next: StoredPrekeySeeds = {
        v: 1,
        current: { seedB64: encodeBase64Url(seed), issuedAt: nowMs },
        ...(stored ? { previous: stored.current } : {}),
      };
      await this.deps.seeds.save(next);
      // La nueva prekey debe volver a publicarse en todos los relays.
      this.registeredPrekeyByOrigin.clear();
      return next;
    } finally {
      zeroize(seed);
    }
  }
}
