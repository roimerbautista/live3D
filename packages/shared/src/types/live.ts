/**
 * Eventos de TikTok LIVE ya normalizados.
 *
 * Nada del resto del proyecto toca los mensajes crudos de TikTok: la capa de ingest
 * traduce todo a estos tipos. Así el simulador es indistinguible del live real, y el
 * día que TikTok cambie un campo hay un solo archivo que tocar.
 */

/** Identidad de quien generó el evento. */
export interface LiveUser {
  /** `User.id` en el proto. Clave primaria: es estable aunque la persona se cambie el @. */
  userId: string;
  /** `User.displayId` en el proto: el @handle. Se puede cambiar, por eso no es la PK. */
  uniqueId: string;
  nickname: string;
  /** URL del CDN de TikTok. Expira: no guardarla como fuente de verdad (ver docs/TIKTOK.md). */
  avatarUrl: string;
}

export interface ChatPayload {
  comment: string;
}

export interface JoinPayload {
  memberCount: number;
}

export interface LikePayload {
  /** Likes de esta tanda. */
  count: number;
  /** Acumulado del live. */
  total: number;
}

export interface FollowPayload {
  totalFollowers: number;
}

export interface SharePayload {
  shareType: string;
}

export interface GiftPayload {
  giftId: string;
  giftName: string;
  /** Cantidad final del combo (ya deduplicado: llega una sola vez por racha). */
  repeatCount: number;
  /** Diamantes totales = costo unitario × repeatCount. */
  coins: number;
  /** `true` si el regalo es de los combinables (los que se mandan en racha). */
  isCombo: boolean;
}

export type LiveEventType = "chat" | "join" | "like" | "follow" | "share" | "gift";

type Evt<T extends LiveEventType, P> = LiveUser & {
  type: T;
  payload: P;
  /** Epoch ms en que lo recibimos nosotros, no el de TikTok. */
  ts: number;
};

export type ChatEvent = Evt<"chat", ChatPayload>;
export type JoinEvent = Evt<"join", JoinPayload>;
export type LikeEvent = Evt<"like", LikePayload>;
export type FollowEvent = Evt<"follow", FollowPayload>;
export type ShareEvent = Evt<"share", SharePayload>;
export type GiftEvent = Evt<"gift", GiftPayload>;

/** Unión discriminada: un `switch (event.type)` tipa el payload solo. */
export type LiveEvent = ChatEvent | JoinEvent | LikeEvent | FollowEvent | ShareEvent | GiftEvent;

/** Estado de la conexión con TikTok, para logs y para el panel de host. */
export type LiveSourceStatus =
  | { state: "idle" }
  | { state: "connecting"; attempt: number }
  | { state: "connected"; roomId: string }
  | { state: "reconnecting"; attempt: number; retryInMs: number; reason: string }
  | { state: "ended"; reason: string };
