import type { LiveEvent, LiveSourceStatus } from "@live3d/shared";

export type LiveEventListener = (event: LiveEvent) => void;
export type LiveStatusListener = (status: LiveSourceStatus) => void;

/**
 * Contrato único para el origen de eventos. Hay dos implementaciones:
 * `LiveSource` (TikTok real) y `FakeSource` (simulador).
 *
 * El resto del servidor no sabe cuál está usando, y ese es el punto: se puede
 * desarrollar y probar carga sin estar en vivo y sin gastar cuota del sign server.
 */
export interface LiveEventSource {
  readonly kind: "live" | "fake";
  start(): Promise<void>;
  stop(): Promise<void>;
  onEvent(listener: LiveEventListener): void;
  onStatus(listener: LiveStatusListener): void;
}

export abstract class BaseLiveSource implements LiveEventSource {
  abstract readonly kind: "live" | "fake";

  private eventListeners: LiveEventListener[] = [];
  private statusListeners: LiveStatusListener[] = [];
  private lastStatus: LiveSourceStatus = { state: "idle" };

  abstract start(): Promise<void>;
  abstract stop(): Promise<void>;

  onEvent(listener: LiveEventListener): void {
    this.eventListeners.push(listener);
  }

  onStatus(listener: LiveStatusListener): void {
    this.statusListeners.push(listener);
    listener(this.lastStatus);
  }

  protected emit(event: LiveEvent): void {
    // Un listener que explota no puede tumbar el ingest ni frenar a los demás.
    for (const listener of this.eventListeners) {
      try {
        listener(event);
      } catch (err) {
        console.error("[ingest] listener falló:", err);
      }
    }
  }

  protected setStatus(status: LiveSourceStatus): void {
    this.lastStatus = status;
    for (const listener of this.statusListeners) {
      try {
        listener(status);
      } catch (err) {
        console.error("[ingest] status listener falló:", err);
      }
    }
  }
}
