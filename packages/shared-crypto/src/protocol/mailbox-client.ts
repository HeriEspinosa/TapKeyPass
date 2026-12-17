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
 * 3. Enviar cualquier contenido sellado hacia un dispositivo cuya identidad ya conocemos.
 * 4. Recoger el buzón: abrir cada sobre SOLO si lo firma un dispositivo conocido. La única
 *    excepción son las presentaciones (`device_link_request`, `workspace_invite`): su identidad
 *    se pide al relay y quien las procesa DEBE comprobar la prueba de la tarjeta de contacto.
 * 5. Confirmar (borrar) los sobres ya procesados.
 */

import {
  MAILBOX,
  MailboxPayloadSchema,
  isIntroductionKind,
  type AuthenticateRequest,
  type AuthenticateResponse,
  type ChallengeResponse,
  type DeviceIdentityPublic,
  type DevicePlatform,
  type DeviceRegistrationRequest,
  type MailboxPayload,
  type PendingItem,
  type PrekeyLookupResponse,
  type RecoveryBackup,
  type RecoveryLocator,
  type SealedEnvelope,
} from '@tapkeypass/shared-types';
import { z } from 'zod';
import { decodeBase64Url, encodeBase64Url, zeroize } from '../core/bytes.js';
import type { HandshakeSigner } from './handshake-auth.js';
import { identityFingerprint } from '../core/identity.js';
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
  /** Pide al relay que borre este dispositivo y su cuenta anónima (supresión). */
  eraseDevice: (origin: string, token: string) => Promise<void>;
  /** `token` (opcional): el plan que cuenta es el del dispositivo que sube el respaldo. */
  putRecovery: (origin: string, locator: RecoveryLocator, backup: RecoveryBackup, token?: string) => Promise<void>;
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

/** Sobre abierto y validado, listo para que la app lo aplique. */
export interface InboxMessage {
  /** Identificador del elemento en el buzón (para confirmarlo). */
  readonly id: string;
  readonly senderDeviceId: string;
  /** Identidad con la que se verificó la firma del sobre. */
  readonly senderIdentity: DeviceIdentityPublic;
  /**
   * `true` si el remitente no era conocido y su identidad la dio el relay (presentación).
   * Quien lo procese debe verificar la prueba de la tarjeta antes de confiar en él.
   */
  readonly introduced: boolean;
  readonly createdAt: number;
  readonly payload: MailboxPayload;
}

export interface FetchedInbox {
  /** Sobres válidos ordenados por fecha de creación. */
  readonly messages: readonly InboxMessage[];
  /** Sobres que no se pudieron abrir o no son para nosotros: se pueden confirmar ya. */
  readonly discardedIds: readonly string[];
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
    const signer = await this.deps.signer();
    await this.sendSealed(origin, peer, {
      kind: 'trust_revocation',
      revokedDeviceId: signer.deviceId,
      revokedAt: this.now(),
    });
  }

  /**
   * Sella cualquier contenido para un dispositivo cuya identidad ya conocemos y lo deposita.
   * La prekey que da el relay solo se acepta si la firma esa identidad.
   */
  public async sendSealed(origin: string, peer: KnownPeer, payload: MailboxPayload): Promise<void> {
    const token = await this.accessToken(origin);
    const signer = await this.deps.signer();
    const lookup = await this.deps.api.lookupPrekey(origin, token, peer.deviceId);
    const envelope = sealEnvelope({
      kind: payload.kind,
      payload,
      senderDeviceId: signer.deviceId,
      sender: signer.identity,
      recipientDeviceId: peer.deviceId,
      recipientIdentity: peer.identity,
      recipientPrekey: lookup.prekey,
      nowMs: this.now(),
    });
    await this.deps.api.deposit(origin, token, envelope);
  }

  /**
   * Identidad pública que el relay tiene registrada para un dispositivo. Solo sirve para
   * compararla con una huella que llegó por otro canal (el QR): nunca se confía en ella sola.
   */
  public async lookupIdentity(origin: string, deviceId: string): Promise<DeviceIdentityPublic> {
    const token = await this.accessToken(origin);
    return (await this.deps.api.lookupPrekey(origin, token, deviceId)).identity;
  }

  /** Confirma (borra del relay) los sobres indicados, en grupos de 100. */
  public async acknowledge(origin: string, ids: readonly string[]): Promise<void> {
    if (ids.length === 0) {
      return;
    }
    const token = await this.accessToken(origin);
    for (let start = 0; start < ids.length; start += 100) {
      await this.deps.api.acknowledge(origin, token, ids.slice(start, start + 100));
    }
  }

  /** Activa (token) o desactiva (`null`) los avisos push en ese relay. */
  public async setPushToken(origin: string, pushToken: string | null): Promise<void> {
    await this.deps.api.setPushToken(origin, await this.accessToken(origin), pushToken);
  }

  /**
   * Borra este dispositivo del relay (supresión) y olvida lo que este cliente sabía de él.
   * Si la app vuelve a usar ese relay, el dispositivo se registra de nuevo como uno nuevo.
   */
  public async eraseRegistration(origin: string): Promise<void> {
    await this.deps.api.eraseDevice(origin, await this.accessToken(origin));
    this.tokenByOrigin.delete(origin);
    this.registeredPrekeyByOrigin.delete(origin);
  }

  /**
   * Recoge y abre el buzón SIN confirmarlo. Acepta sobres firmados por `knownPeers` y
   * presentaciones de desconocidos (con la identidad que da el relay, marcadas `introduced`).
   * Quien llama aplica los mensajes y después confirma con `acknowledge`.
   */
  public async fetchInbox(origin: string, knownPeers: readonly KnownPeer[]): Promise<FetchedInbox> {
    const token = await this.accessToken(origin);
    const items = await this.deps.api.fetchPending(origin, token);
    if (items.length === 0) {
      return { messages: [], discardedIds: [] };
    }
    const signer = await this.deps.signer();
    const seeds = await this.currentSeeds();
    const secrets = [seeds.current, seeds.previous]
      .filter((seed): seed is z.infer<typeof StoredSeedSchema> => seed !== undefined)
      .map((seed) => derivePrekeyMaterial(decodeBase64Url(seed.seedB64)).secret);
    const findPrekeySecret = (prekeyId: string): KemPrekeySecret | null =>
      secrets.find((secret) => secret.prekeyId === prekeyId) ?? null;

    const messages: InboxMessage[] = [];
    const discardedIds: string[] = [];
    try {
      const ordered = [...items].sort((a, b) => a.envelope.createdAt - b.envelope.createdAt);
      for (const item of ordered) {
        const message = await this.openItem(origin, token, item, signer.deviceId, knownPeers, findPrekeySecret);
        if (message) {
          messages.push(message);
        } else {
          discardedIds.push(item.id);
        }
      }
    } finally {
      for (const secret of secrets) {
        secret.zeroize();
      }
    }
    return { messages, discardedIds };
  }

  /**
   * Recoge el buzón, devuelve las revocaciones válidas y confirma todos los sobres.
   * La usa la extensión, que solo entiende `trust_revocation`.
   */
  public async processInbox(origin: string, knownPeers: readonly KnownPeer[]): Promise<InboxResult> {
    const inbox = await this.fetchInbox(origin, knownPeers);
    const revokedBy = new Set<string>();
    let discarded = inbox.discardedIds.length;
    for (const message of inbox.messages) {
      // Un dispositivo solo puede revocar SU PROPIO vínculo con nosotros.
      if (
        !message.introduced &&
        message.payload.kind === 'trust_revocation' &&
        message.payload.revokedDeviceId === message.senderDeviceId
      ) {
        revokedBy.add(message.senderDeviceId);
      } else {
        discarded += 1;
      }
    }
    await this.acknowledge(origin, [...inbox.discardedIds, ...inbox.messages.map((message) => message.id)]);
    return { revokedBy: Array.from(revokedBy), discarded };
  }

  private async openItem(
    origin: string,
    token: string,
    item: PendingItem,
    selfDeviceId: string,
    knownPeers: readonly KnownPeer[],
    findPrekeySecret: (prekeyId: string) => KemPrekeySecret | null,
  ): Promise<InboxMessage | null> {
    const senderDeviceId = item.envelope.senderDeviceId;
    const known = knownPeers.find((candidate) => candidate.deviceId === senderDeviceId);
    let identity: DeviceIdentityPublic | null = known?.identity ?? null;
    const introduced = !known && isIntroductionKind(item.envelope.kind);
    if (introduced) {
      try {
        identity = (await this.deps.api.lookupPrekey(origin, token, senderDeviceId)).identity;
      } catch {
        identity = null;
      }
    }
    if (!identity) {
      return null;
    }
    try {
      const opened = openEnvelope({
        envelope: item.envelope,
        expectedRecipientDeviceId: selfDeviceId,
        senderIdentity: identity,
        findPrekeySecret,
        payloadSchema: MailboxPayloadSchema,
        nowMs: this.now(),
      });
      if (opened.payload.kind !== opened.envelope.kind) {
        return null;
      }
      // En una presentación, la identidad que trae el contenido debe ser la misma que firmó.
      if (
        introduced &&
        (opened.payload.kind === 'device_link_request' || opened.payload.kind === 'workspace_invite') &&
        identityFingerprint(opened.payload.identity) !== identityFingerprint(identity)
      ) {
        return null;
      }
      return {
        id: item.id,
        senderDeviceId,
        senderIdentity: identity,
        introduced,
        createdAt: opened.envelope.createdAt,
        payload: opened.payload,
      };
    } catch {
      return null;
    }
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
