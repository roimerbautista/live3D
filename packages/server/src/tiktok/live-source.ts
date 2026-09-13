import { TikTokLiveConnection, WebcastEvent } from "tiktok-live-connector";
import type { LiveUser } from "@live3d/shared";
import { BaseLiveSource } from "./source.js";

const BACKOFF_MIN_MS = 3_000;
const BACKOFF_MAX_MS = 60_000;

/**
 * Los tipos de `tiktok-live-connector` no resuelven bajo `moduleResolution: NodeNext`:
 * la clase hereda de `TypedEventEmitter`, de `typed-emitter`, un paquete solo-tipos
 * cuyo `main` apunta a un `types.js` que no existe en el tarball. Resultado:
 * `connection.on` no existe para TypeScript aunque en runtime esté perfecto.
 *
 * En vez de salpicar `as any` por cada suscripción, declaramos acá la única
 * superficie que usamos y hacemos un solo cast en el borde.
 */
type WebcastEmitter = {
  on(event: string, handler: (data: any) => void): unknown;
};

export interface LiveSourceOptions {
  /** Usuario de TikTok, sin @. */
  username: string;
  /** API key de Euler Stream. Opcional: sin ella se usan los límites del tier gratis. */
  signApiKey?: string;
}

/**
 * Ingest real de TikTok LIVE.
 *
 * OJO con los nombres de campos: el README de `tiktok-live-connector` documenta la
 * forma vieja (`user.uniqueId`, `likeCount`, `repeatEnd: boolean`), que hoy solo
 * existe en el export `/legacy`. La v2 emite los mensajes protobuf crudos, donde es
 * `user.id`, `user.displayId`, `count`/`total` y `repeatEnd: number`. Ver docs/TIKTOK.md.
 */
export class LiveSource extends BaseLiveSource {
  readonly kind = "live" as const;

  private connection?: TikTokLiveConnection;
  private attempt = 0;
  private retryTimer?: NodeJS.Timeout;
  private stopped = false;

  constructor(private readonly options: LiveSourceOptions) {
    super();
  }

  async start(): Promise<void> {
    this.stopped = false;
    await this.connect();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
    try {
      this.connection?.disconnect();
    } catch {
      // desconectar algo que ya está caído no es un error
    }
    this.connection = undefined;
    this.setStatus({ state: "idle" });
  }

  private async connect(): Promise<void> {
    if (this.stopped) return;

    this.attempt++;
    this.setStatus({ state: "connecting", attempt: this.attempt });

    const connection = new TikTokLiveConnection(this.options.username, {
      signApiKey: this.options.signApiKey,
      processInitialData: true,
      fetchRoomInfoOnConnect: true,
      // NO activar: `enableExtendedGiftInfo` pega a un endpoint de Euler Stream que
      // exige plan Business, y hace fallar la conexión entera con un error de firma
      // que parece un problema de auth pero no lo es. Tampoco hace falta: el costo en
      // diamantes ya viene en `gift.diamondCount` del protobuf.
      enableExtendedGiftInfo: false,
    });

    this.connection = connection;
    this.bindEvents(connection);

    try {
      const state = await connection.connect();
      this.attempt = 0;
      this.setStatus({ state: "connected", roomId: String(state.roomId ?? "") });
    } catch (err) {
      this.scheduleReconnect(err instanceof Error ? err.message : String(err));
    }
  }

  /**
   * Backoff exponencial con jitter. No es opcional: cada intento de conexión consume
   * cuota del sign server de Euler Stream, y un loop de reconexión te deja sin tier
   * gratis en minutos.
   */
  private scheduleReconnect(reason: string): void {
    if (this.stopped) return;

    const base = Math.min(BACKOFF_MIN_MS * 2 ** (this.attempt - 1), BACKOFF_MAX_MS);
    const retryInMs = Math.round(base * (0.8 + Math.random() * 0.4));

    this.setStatus({ state: "reconnecting", attempt: this.attempt, retryInMs, reason });
    this.retryTimer = setTimeout(() => void this.connect(), retryInMs);
  }

  private bindEvents(connection: TikTokLiveConnection): void {
    const emitter = connection as unknown as WebcastEmitter;

    emitter.on(WebcastEvent.CHAT, (data: any) => {
      // OJO: en el proto **v3** el texto del comentario es `content`. En el v1 era
      // `comment`, y ese nombre es el que documenta el README. Si se lee `comment`,
      // los eventos de chat llegan igual pero con el texto en `undefined`: nadie
      // comenta nunca, no hay burbujas, no funciona ningún comando, y no aparece
      // ni un error. Se aceptan los dos por las dudas.
      const comment = String(data?.content ?? data?.comment ?? "").trim();
      if (!comment) return;
      this.emit({ ...toUser(data?.user), type: "chat", ts: Date.now(), payload: { comment } });
    });

    emitter.on(WebcastEvent.MEMBER, (data: any) => {
      this.emit({
        ...toUser(data?.user),
        type: "join",
        ts: Date.now(),
        payload: { memberCount: num(data?.memberCount) },
      });
    });

    emitter.on(WebcastEvent.LIKE, (data: any) => {
      this.emit({
        ...toUser(data?.user),
        type: "like",
        ts: Date.now(),
        payload: { count: num(data?.count), total: num(data?.total) },
      });
    });

    emitter.on(WebcastEvent.FOLLOW, (data: any) => {
      this.emit({
        ...toUser(data?.user),
        type: "follow",
        ts: Date.now(),
        payload: { totalFollowers: num(data?.followCount) },
      });
    });

    emitter.on(WebcastEvent.SHARE, (data: any) => {
      this.emit({
        ...toUser(data?.user),
        type: "share",
        ts: Date.now(),
        payload: { shareType: String(data?.shareType ?? "") },
      });
    });

    emitter.on(WebcastEvent.GIFT, (data: any) => {
      const event = normalizeGift(data);
      if (event) this.emit(event);
    });

    emitter.on(WebcastEvent.STREAM_END, () => {
      this.setStatus({ state: "ended", reason: "el live terminó" });
      if (!this.stopped) this.scheduleReconnect("el live terminó");
    });

    emitter.on("disconnected", () => {
      if (!this.stopped) this.scheduleReconnect("se cortó la conexión");
    });

    // Solo el mensaje: el estado `reconnecting` ya explica qué pasó y cuándo reintenta.
    // Volcar el stack completo en cada intento tapa el log entero.
    emitter.on("error", (err: any) => {
      console.error(`[ingest] error: ${err?.info ?? err?.message ?? err}`);
    });
  }
}

/**
 * Dedupe de rachas. Los regalos combinables (`gift.type === 1`) emiten un evento por
 * cada repetición; solo el último trae `repeatEnd`. Sin este filtro, un combo de 20
 * rosas acredita 20 veces el premio completo.
 */
export function normalizeGift(data: any) {
  const isCombo = num(data?.gift?.type) === 1;
  if (isCombo && !num(data?.repeatEnd)) return null;

  const repeatCount = Math.max(1, num(data?.repeatCount));
  const unitCoins = num(data?.gift?.diamondCount) || num(data?.extendedGiftInfo?.diamond_count);

  return {
    ...toUser(data?.user),
    type: "gift" as const,
    ts: Date.now(),
    payload: {
      giftId: String(data?.giftId ?? data?.gift?.id ?? ""),
      giftName: String(data?.gift?.name ?? data?.extendedGiftInfo?.name ?? "regalo"),
      repeatCount,
      coins: unitCoins * repeatCount,
      isCombo,
    },
  };
}

function toUser(user: any): LiveUser {
  return {
    userId: String(user?.id ?? ""),
    uniqueId: String(user?.displayId ?? ""),
    nickname: String(user?.nickname ?? user?.displayId ?? "anónimo"),
    avatarUrl: String(user?.avatarThumb?.urlList?.[0] ?? ""),
  };
}

function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}
