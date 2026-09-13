import type { LiveEvent } from "@live3d/shared";

type Listener = (event: LiveEvent) => void;

/**
 * Puente entre el ingest de TikTok (que vive en el proceso) y las rooms de Colyseus
 * (que las crea el matchmaker cuando alguien entra).
 *
 * No se pueden cablear directo porque la room todavía no existe cuando arranca el
 * ingest, y puede morir y volver a nacer. La room se suscribe en `onCreate` y se
 * desuscribe en `onDispose`.
 */
class LiveBus {
  private listeners = new Set<Listener>();

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  publish(event: LiveEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (err) {
        console.error("[live-bus] listener falló:", err);
      }
    }
  }

  get listenerCount(): number {
    return this.listeners.size;
  }
}

export const liveBus = new LiveBus();
