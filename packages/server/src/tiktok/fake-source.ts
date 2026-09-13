import type { LiveEvent, LiveEventType, LiveUser } from "@live3d/shared";
import { BaseLiveSource } from "./source.js";

export interface FakeSourceOptions {
  /** Eventos por segundo. Subilo a 500 para el modo "tormenta" y probar carga. */
  eventsPerSecond: number;
  /** Cuántos espectadores distintos circulan. */
  audienceSize: number;
}

const NICKS = [
  "Sofi", "Tincho", "Guada", "Nacho", "Cami", "Fede", "Juli", "Mati", "Belu", "Santi",
  "Rocío", "Lauti", "Agus", "Meli", "Thiago", "Ivi", "Brisa", "Gonza", "Zoe", "Ciro",
];

const COMMENTS = [
  "hola a todos", "primera vez que entro", "jajaja", "saludos desde Córdoba",
  "!bailar", "!seguirme", "!ir plaza", "/bailar", "!fila", "!saludar",
  "qué es esto?", "sos grande", "cómo juego?", "se puede entrar desde el celu?",
  "me aparecio!!", "buenisimo", "saludame porfa", "vamosss",
];

const GIFTS = [
  { giftId: "5655", giftName: "Rosa", coins: 1, isCombo: true },
  { giftId: "5269", giftName: "Dedito arriba", coins: 5, isCombo: true },
  { giftId: "5487", giftName: "Corazón", coins: 10, isCombo: true },
  { giftId: "6247", giftName: "Sombrero y bigote", coins: 99, isCombo: false },
  { giftId: "5658", giftName: "Corona", coins: 1000, isCombo: false },
];

/** Pesos de aparición: en un live real los comentarios y likes son la mayoría. */
const MIX: Array<[LiveEventType, number]> = [
  ["chat", 45],
  ["like", 30],
  ["join", 15],
  ["follow", 5],
  ["share", 3],
  ["gift", 2],
];

/**
 * Simulador de eventos.
 *
 * No es un lujo: `tiktok-live-connector` solo funciona si hay un live activo, y cada
 * conexión gasta cuota del sign server. Sin esto no se puede programar salvo mientras
 * estás transmitiendo.
 */
export class FakeSource extends BaseLiveSource {
  readonly kind = "fake" as const;

  private timer?: NodeJS.Timeout;
  private audience: LiveUser[] = [];
  private totalLikes = 0;
  private memberCount = 0;

  constructor(private readonly options: FakeSourceOptions) {
    super();
  }

  async start(): Promise<void> {
    // El índice va en el nick: sin eso salían nombres repetidos y parecía que el
    // mundo duplicaba usuarios, cuando en realidad eran personas distintas.
    this.audience = Array.from({ length: this.options.audienceSize }, (_, i) => {
      const nick = `${pick(NICKS)}${i + 1}`;
      return {
        userId: `fake_${100000 + i}`,
        uniqueId: nick.toLowerCase(),
        nickname: nick,
        avatarUrl: fakeAvatar(nick, i),
      };
    });

    this.setStatus({ state: "connecting", attempt: 1 });

    // Un intervalo por evento no escala a 500/s, así que agrupamos por tick de 100 ms.
    const tickMs = 100;
    const perTick = Math.max(1, Math.round((this.options.eventsPerSecond * tickMs) / 1000));

    this.timer = setInterval(() => {
      for (let i = 0; i < perTick; i++) this.emit(this.randomEvent());
    }, tickMs);

    this.setStatus({ state: "connected", roomId: "fake-room" });
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    this.setStatus({ state: "idle" });
  }

  private randomEvent(): LiveEvent {
    const user = pick(this.audience);
    const ts = Date.now();

    switch (weighted(MIX)) {
      case "chat":
        return { ...user, type: "chat", ts, payload: { comment: pick(COMMENTS) } };

      case "like": {
        const count = randomInt(1, 15);
        this.totalLikes += count;
        return { ...user, type: "like", ts, payload: { count, total: this.totalLikes } };
      }

      case "join":
        this.memberCount++;
        return { ...user, type: "join", ts, payload: { memberCount: this.memberCount } };

      case "follow":
        return { ...user, type: "follow", ts, payload: { totalFollowers: randomInt(10, 5000) } };

      case "share":
        return { ...user, type: "share", ts, payload: { shareType: "friend" } };

      case "gift": {
        const gift = pick(GIFTS);
        const repeatCount = gift.isCombo ? randomInt(1, 20) : 1;
        return {
          ...user,
          type: "gift",
          ts,
          payload: {
            giftId: gift.giftId,
            giftName: gift.giftName,
            repeatCount,
            coins: gift.coins * repeatCount,
            isCombo: gift.isCombo,
          },
        };
      }
    }
  }
}

/**
 * Foto de perfil sintética como data-URI, para que el camino de "cargar la imagen
 * del usuario" también se ejercite con el simulador. Si solo funcionara con el live
 * real, este código se probaría por primera vez al aire.
 */
function fakeAvatar(nick: string, seed: number): string {
  const hue = (seed * 47) % 360;
  const initial = nick.slice(0, 1).toUpperCase();
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72">` +
    `<rect width="72" height="72" fill="hsl(${hue},58%,48%)"/>` +
    `<text x="36" y="50" font-size="38" font-family="sans-serif" fill="#fff" text-anchor="middle">${initial}</text>` +
    `</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)]!;
}

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function weighted(entries: ReadonlyArray<readonly [LiveEventType, number]>): LiveEventType {
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = Math.random() * total;
  for (const [value, weight] of entries) {
    roll -= weight;
    if (roll <= 0) return value;
  }
  return entries[0]![0];
}
