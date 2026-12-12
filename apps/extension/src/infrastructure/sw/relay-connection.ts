/**
 * Conexión WebSocket resiliente del Service Worker con el servidor relay Zero-Knowledge.
 * Autor: Ing. Heri Espinosa
 *
 * Responsabilidades (y solo estas):
 * - Abrir el socket y unirse a la sala (`join_session`) como rol `extension`.
 * - Heartbeat periódico para mantener viva la sala en el relay.
 * - Reconexión automática con backoff exponencial + jitter (500 ms → 15 s) ante cortes no intencionales.
 * - Validar con Zod cada mensaje recibido del relay antes de entregarlo a los controladores.
 *
 * Mejora de robustez: los eventos de un socket antiguo (por ejemplo, el `close` tardío de una
 * sesión anterior) se ignoran, de modo que nunca pueden anular ni reprogramar el socket vigente.
 */

import {
  RelayServerMessageSchema,
  type RelayClientMessage,
  type RelayServerMessage,
} from '@tapkeypass/shared-types';

const INITIAL_RECONNECT_DELAY_MS = 500;
const MAX_RECONNECT_DELAY_MS = 15_000;
const RECONNECT_JITTER_MS = 250;
const HEARTBEAT_INTERVAL_MS = 20_000;

export interface RelayConnectionHandlers {
  /** El socket se abrió y ya se envió `join_session`. */
  readonly onOpen: () => void;
  /** Mensaje del relay ya validado por esquema. */
  readonly onMessage: (message: RelayServerMessage) => void;
  /** El socket se cerró sin que lo pidiéramos; se programará una reconexión. */
  readonly onUnexpectedClose: () => void;
  /** Error de red al conectar o durante la conexión. */
  readonly onError: () => void;
}

interface ConnectionTarget {
  readonly relayUrl: string;
  readonly sessionId: string;
}

export class RelayConnection {
  private readonly handlers: RelayConnectionHandlers;
  private socket: WebSocket | null = null;
  private target: ConnectionTarget | null = null;
  private intentionalClose = false;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  public constructor(handlers: RelayConnectionHandlers) {
    this.handlers = handlers;
  }

  /** `true` si el socket está abierto o en proceso de conexión. */
  public isActive(): boolean {
    return (
      this.socket !== null &&
      (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)
    );
  }

  /**
   * Abre la conexión hacia el relay para la sesión indicada (no hace nada si ya está activa).
   */
  public connect(relayUrl: string, sessionId: string): void {
    if (this.isActive()) {
      return;
    }

    this.target = { relayUrl, sessionId };
    this.intentionalClose = false;

    const ws = new WebSocket(relayUrl);
    this.socket = ws;

    ws.addEventListener('open', () => {
      if (this.socket !== ws) {
        return;
      }
      this.reconnectAttempt = 0;
      this.send({ type: 'join_session', sessionId, role: 'extension' });
      this.handlers.onOpen();
      this.startHeartbeat(sessionId);
    });

    ws.addEventListener('message', (event: MessageEvent<string>) => {
      if (this.socket !== ws) {
        return;
      }
      this.handleRaw(event.data);
    });

    ws.addEventListener('close', () => {
      if (this.socket !== ws) {
        return;
      }
      this.stopTimers();
      this.socket = null;
      if (!this.intentionalClose && this.target) {
        this.handlers.onUnexpectedClose();
        this.scheduleReconnect();
      }
    });

    ws.addEventListener('error', () => {
      if (this.socket !== ws) {
        return;
      }
      this.handlers.onError();
    });
  }

  /**
   * Envía un mensaje al relay. Devuelve `false` si el socket no está abierto.
   */
  public send(message: RelayClientMessage): boolean {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.socket.send(JSON.stringify(message));
    return true;
  }

  /**
   * Cierre intencional: avisa al relay (`leave_session`), detiene temporizadores y no reconecta.
   */
  public close(): void {
    this.intentionalClose = true;
    this.stopTimers();

    if (this.target) {
      this.send({ type: 'leave_session', sessionId: this.target.sessionId });
    }
    this.socket?.close(1000, 'Unpaired by user');
    this.socket = null;
    this.target = null;
  }

  private handleRaw(rawData: string): void {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawData);
    } catch {
      return;
    }

    const parsed = RelayServerMessageSchema.safeParse(parsedJson);
    if (parsed.success) {
      this.handlers.onMessage(parsed.data);
    }
  }

  private startHeartbeat(sessionId: string): void {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
    }
    this.heartbeatTimer = setInterval(() => {
      this.send({ type: 'heartbeat', sessionId, timestamp: Date.now() });
    }, HEARTBEAT_INTERVAL_MS);
  }

  private scheduleReconnect(): void {
    const target = this.target;
    if (this.intentionalClose || !target) {
      return;
    }
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
    }

    const exponentialDelay = Math.min(
      INITIAL_RECONNECT_DELAY_MS * 2 ** this.reconnectAttempt,
      MAX_RECONNECT_DELAY_MS,
    );
    const jitter = Math.floor(Math.random() * RECONNECT_JITTER_MS);
    this.reconnectAttempt += 1;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect(target.relayUrl, target.sessionId);
    }, exponentialDelay + jitter);
  }

  private stopTimers(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }
}
