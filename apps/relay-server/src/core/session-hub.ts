/**
 * Núcleo de enrutamiento de sesiones Zero-Knowledge (Clean Architecture — Core).
 * Autor: Ing. Heri Espinosa
 *
 * Esta capa es 100% independiente de Fastify y WebSocket concreto: opera sobre el puerto
 * `PeerSocketPort`. El hub jamás inspecciona ni descifra credenciales; su única función es:
 * 1) Mantener salas efímeras de máximo 2 participantes (1 extensión + 1 móvil).
 * 2) Bloquear secuestro de sesión (un tercer participante no puede reemplazar a uno activo).
 * 3) Reenviar ofertas/respuestas PQ y tramas `encrypted_frame` con latencia sub-milisegundo.
 * 4) Aplicar límite de tasa por conexión y expiración automática por TTL.
 * 5) Fase 7a: si la política lo exige, rechazar ofertas cuya suite KEM no sea la requerida (la
 *    suite viaja en claro en la oferta; el resto del canal sigue siendo opaco para el relay).
 */

import type {
  HandshakePqOffer,
  KemSuiteId,
  PeerRole,
  RelayClientMessage,
  RelayServerMessage,
} from '@tapkeypass/shared-types';

export interface PeerSocketPort {
  readonly id: string;
  sendMessage: (message: RelayServerMessage) => void;
  closeSocket: (code: number, reason: string) => void;
}

interface SessionRoom {
  readonly sessionId: string;
  readonly createdAt: number;
  lastActivityAt: number;
  extension: PeerSocketPort | null;
  mobile: PeerSocketPort | null;
  pendingOffer: {
    readonly offer: HandshakePqOffer;
    readonly storedAt: number;
  } | null;
}

interface PeerBinding {
  readonly sessionId: string;
  readonly role: PeerRole;
}

interface RateBucket {
  count: number;
  windowStartMs: number;
}

export interface HubMetrics {
  readonly activeSessions: number;
  readonly connectedPeers: number;
  readonly routedFrames: number;
}

export interface RelaySessionHubOptions {
  readonly sessionTtlMs: number;
  readonly pairingTtlMs: number;
  readonly wsMaxMessagesPerWindow: number;
  readonly rateLimitWindowMs: number;
  /** Suite KEM obligatoria (`RELAY_POLICY_REQUIRE_KEM1024`); `null`: se admite cualquiera. */
  readonly requiredKemSuite?: KemSuiteId | null;
}

export class RelaySessionHub {
  private readonly rooms = new Map<string, SessionRoom>();
  private readonly peerBindings = new Map<string, PeerBinding>();
  private readonly rateBuckets = new Map<string, RateBucket>();
  private readonly options: RelaySessionHubOptions;
  private routedFramesCount = 0;

  public constructor(options: RelaySessionHubOptions) {
    this.options = options;
  }

  /**
   * Procesa cualquier mensaje ya validado por Zod proveniente de un socket cliente.
   */
  public handleClientMessage(
    socket: PeerSocketPort,
    message: RelayClientMessage,
    nowMs: number = Date.now(),
  ): void {
    if (!this.consumeRateLimit(socket.id, nowMs)) {
      socket.sendMessage({
        type: 'relay_error',
        code: 'RATE_LIMITED',
        message: 'Demasiados mensajes enviados en la ventana actual. Intenta de nuevo en unos segundos.',
      });
      return;
    }

    switch (message.type) {
      case 'join_session':
        this.handleJoin(socket, message.sessionId, message.role, nowMs);
        return;

      case 'leave_session':
        this.handleDisconnect(socket.id, nowMs);
        return;

      case 'heartbeat':
        this.handleHeartbeat(socket, message.sessionId, nowMs);
        return;

      case 'handshake_pq_offer':
        this.handlePqOffer(socket, message, nowMs);
        return;

      case 'handshake_pq_answer':
        this.forwardToOppositePeer(socket, message.sessionId, 'mobile', message, nowMs);
        return;

      case 'handshake_confirm':
        this.forwardToOppositePeer(socket, message.sessionId, 'extension', message, nowMs);
        return;

      case 'encrypted_frame': {
        const expectedSenderRole: PeerRole =
          message.direction === 'ext_to_mobile' ? 'extension' : 'mobile';
        this.forwardToOppositePeer(socket, message.sessionId, expectedSenderRole, message, nowMs);
        return;
      }
    }
  }

  /**
   * Limpia las referencias cuando un socket se desconecta y notifica al par restante.
   */
  public handleDisconnect(socketId: string, nowMs: number = Date.now()): void {
    this.rateBuckets.delete(socketId);
    const binding = this.peerBindings.get(socketId);
    if (!binding) {
      return;
    }

    this.peerBindings.delete(socketId);
    const room = this.rooms.get(binding.sessionId);
    if (!room) {
      return;
    }

    if (binding.role === 'extension' && room.extension?.id === socketId) {
      room.extension = null;
      room.pendingOffer = null;
      room.mobile?.sendMessage({
        type: 'peer_status',
        sessionId: room.sessionId,
        peerRole: 'extension',
        connected: false,
        serverTime: nowMs,
      });
    } else if (binding.role === 'mobile' && room.mobile?.id === socketId) {
      room.mobile = null;
      room.extension?.sendMessage({
        type: 'peer_status',
        sessionId: room.sessionId,
        peerRole: 'mobile',
        connected: false,
        serverTime: nowMs,
      });
    }

    if (!room.extension && !room.mobile) {
      this.rooms.delete(room.sessionId);
    }
  }

  /**
   * Elimina salas inactivas que superaron su TTL para mantener memoria estrictamente acotada.
   */
  public sweepExpiredSessions(nowMs: number = Date.now()): number {
    let removed = 0;

    for (const [sessionId, room] of this.rooms.entries()) {
      if (room.pendingOffer && nowMs - room.pendingOffer.storedAt > this.options.pairingTtlMs) {
        room.pendingOffer = null;
      }

      if (nowMs - room.lastActivityAt > this.options.sessionTtlMs) {
        if (room.extension) {
          this.peerBindings.delete(room.extension.id);
          room.extension.closeSocket(4001, 'Sesión expirada por inactividad.');
        }
        if (room.mobile) {
          this.peerBindings.delete(room.mobile.id);
          room.mobile.closeSocket(4001, 'Sesión expirada por inactividad.');
        }
        this.rooms.delete(sessionId);
        removed += 1;
      }
    }

    return removed;
  }

  public getMetrics(): HubMetrics {
    return {
      activeSessions: this.rooms.size,
      connectedPeers: this.peerBindings.size,
      routedFrames: this.routedFramesCount,
    };
  }

  private handleJoin(
    socket: PeerSocketPort,
    sessionId: string,
    role: PeerRole,
    nowMs: number,
  ): void {
    // Si el socket ya estaba en otra sala, se desconecta limpiamente primero.
    const existingBinding = this.peerBindings.get(socket.id);
    if (existingBinding && (existingBinding.sessionId !== sessionId || existingBinding.role !== role)) {
      this.handleDisconnect(socket.id, nowMs);
    }

    let room = this.rooms.get(sessionId);
    if (!room) {
      room = {
        sessionId,
        createdAt: nowMs,
        lastActivityAt: nowMs,
        extension: null,
        mobile: null,
        pendingOffer: null,
      };
      this.rooms.set(sessionId, room);
    }

    const currentOccupant = role === 'extension' ? room.extension : room.mobile;
    if (currentOccupant && currentOccupant.id !== socket.id) {
      socket.sendMessage({
        type: 'relay_error',
        code: 'ROLE_ALREADY_OCCUPIED',
        message: 'La sesión ya cuenta con un dispositivo activo para este rol.',
      });
      return;
    }

    if (role === 'extension') {
      room.extension = socket;
    } else {
      room.mobile = socket;
    }
    room.lastActivityAt = nowMs;
    this.peerBindings.set(socket.id, { sessionId, role });

    const oppositePeer = role === 'extension' ? room.mobile : room.extension;

    socket.sendMessage({
      type: 'session_joined',
      sessionId,
      role,
      peerConnected: oppositePeer !== null,
      serverTime: nowMs,
    });

    if (oppositePeer) {
      oppositePeer.sendMessage({
        type: 'peer_status',
        sessionId,
        peerRole: role,
        connected: true,
        serverTime: nowMs,
      });
    }

    // Si el móvil entra y la extensión ya había depositado la oferta PQ vigente, se entrega al instante.
    if (
      role === 'mobile' &&
      room.pendingOffer &&
      nowMs - room.pendingOffer.storedAt <= this.options.pairingTtlMs
    ) {
      socket.sendMessage(room.pendingOffer.offer);
    }
  }

  private handleHeartbeat(socket: PeerSocketPort, sessionId: string, nowMs: number): void {
    const binding = this.peerBindings.get(socket.id);
    if (!binding || binding.sessionId !== sessionId) {
      socket.sendMessage({
        type: 'relay_error',
        code: 'NOT_IN_SESSION',
        message: 'El socket no pertenece a la sesión indicada.',
      });
      return;
    }

    const room = this.rooms.get(sessionId);
    if (room) {
      room.lastActivityAt = nowMs;
    }

    socket.sendMessage({
      type: 'heartbeat_ack',
      sessionId,
      serverTime: nowMs,
    });
  }

  private handlePqOffer(
    socket: PeerSocketPort,
    offer: HandshakePqOffer,
    nowMs: number,
  ): void {
    const binding = this.peerBindings.get(socket.id);
    if (!binding || binding.sessionId !== offer.sessionId || binding.role !== 'extension') {
      socket.sendMessage({
        type: 'relay_error',
        code: 'UNAUTHORIZED_PEER',
        message: 'Solo la extensión vinculada a la sesión puede emitir la oferta post-cuántica.',
      });
      return;
    }

    const requiredSuite = this.options.requiredKemSuite ?? null;
    if (requiredSuite !== null && offer.suite !== requiredSuite) {
      socket.sendMessage({
        type: 'relay_error',
        code: 'POLICY_DENIED',
        message: 'La política del relay exige la suite ' + requiredSuite + '.',
      });
      return;
    }

    const room = this.rooms.get(offer.sessionId);
    if (!room) {
      return;
    }

    room.lastActivityAt = nowMs;
    room.pendingOffer = { offer, storedAt: nowMs };

    if (room.mobile) {
      room.mobile.sendMessage(offer);
      this.routedFramesCount += 1;
    }
  }

  private forwardToOppositePeer(
    socket: PeerSocketPort,
    sessionId: string,
    expectedSenderRole: PeerRole,
    message: RelayServerMessage,
    nowMs: number,
  ): void {
    const binding = this.peerBindings.get(socket.id);
    if (!binding || binding.sessionId !== sessionId || binding.role !== expectedSenderRole) {
      socket.sendMessage({
        type: 'relay_error',
        code: 'UNAUTHORIZED_PEER',
        message: 'El emisor no coincide con el rol o sesión autorizados para esta trama.',
      });
      return;
    }

    const room = this.rooms.get(sessionId);
    if (!room) {
      return;
    }

    room.lastActivityAt = nowMs;
    if (message.type === 'handshake_confirm') {
      // Una vez confirmado el handshake, limpiamos la oferta inicial en caché.
      room.pendingOffer = null;
    }

    const recipient = expectedSenderRole === 'extension' ? room.mobile : room.extension;
    if (!recipient) {
      socket.sendMessage({
        type: 'relay_error',
        code: 'PEER_OFFLINE',
        message: 'El dispositivo emparejado no está conectado en este instante.',
      });
      return;
    }

    recipient.sendMessage(message);
    this.routedFramesCount += 1;
  }

  private consumeRateLimit(socketId: string, nowMs: number): boolean {
    const bucket = this.rateBuckets.get(socketId);
    if (!bucket || nowMs - bucket.windowStartMs > this.options.rateLimitWindowMs) {
      this.rateBuckets.set(socketId, { count: 1, windowStartMs: nowMs });
      return true;
    }

    if (bucket.count >= this.options.wsMaxMessagesPerWindow) {
      return false;
    }

    bucket.count += 1;
    return true;
  }
}
