import type { LiveEvent, LiveSourceStatus } from "@live3d/shared";
import { FakeSource } from "./fake-source.js";
import { LiveSource } from "./live-source.js";
import type { LiveEventSource } from "./source.js";

export type { LiveEventSource } from "./source.js";
export { FakeSource } from "./fake-source.js";
export { LiveSource } from "./live-source.js";

/** Arma el origen de eventos según el `.env`. `TIKTOK_SOURCE=live|fake`. */
export function createLiveEventSource(overrideUsername?: string): LiveEventSource {
  const username = overrideUsername?.replace(/^@/, "") ?? process.env.TIKTOK_USERNAME?.replace(/^@/, "");
  const useLive = (overrideUsername ? "live" : process.env.TIKTOK_SOURCE) === "live";

  if (useLive) {
    if (!username || username === "tu_usuario") {
      throw new Error(
        "TIKTOK_SOURCE=live pero falta TIKTOK_USERNAME en el .env (o pasá el usuario por argumento)."
      );
    }
    return new LiveSource({ username, signApiKey: process.env.TIKTOK_SIGN_API_KEY || undefined });
  }

  return new FakeSource({
    eventsPerSecond: numFromEnv("FAKE_EVENTS_PER_SECOND", 3),
    audienceSize: numFromEnv("FAKE_AUDIENCE_SIZE", 40),
  });
}

/** Log legible del estado de la conexión, para la consola y para el panel de host. */
export function describeStatus(status: LiveSourceStatus): string {
  switch (status.state) {
    case "idle":
      return "⏸  detenido";
    case "connecting":
      return `⏳ conectando (intento ${status.attempt})…`;
    case "connected":
      return `✅ conectado — room ${status.roomId}`;
    case "reconnecting":
      return `🔁 reintento ${status.attempt} en ${Math.round(status.retryInMs / 1000)}s — ${status.reason}`;
    case "ended":
      return `🔴 ${status.reason}`;
  }
}

/** Una línea por evento, para `npm run tiktok:test`. */
export function describeEvent(event: LiveEvent): string {
  const who = `@${event.uniqueId || event.userId}`;
  switch (event.type) {
    case "chat":
      return `💬 ${who}: ${event.payload.comment}`;
    case "join":
      return `👋 ${who} entró (${event.payload.memberCount} en la sala)`;
    case "like":
      return `❤️  ${who} +${event.payload.count} likes (total ${event.payload.total})`;
    case "follow":
      return `⭐ ${who} te empezó a seguir`;
    case "share":
      return `📤 ${who} compartió el live`;
    case "gift":
      return `🎁 ${who} mandó ${event.payload.repeatCount}× ${event.payload.giftName} (${event.payload.coins} 💎)`;
  }
}

function numFromEnv(key: string, fallback: number): number {
  const parsed = Number(process.env[key]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}
