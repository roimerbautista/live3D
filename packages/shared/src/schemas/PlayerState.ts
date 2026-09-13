import { Schema, type } from "@colyseus/schema";

/** Qué está haciendo el avatar. El cliente lo usa para elegir la animación y el servidor para la IA. */
export const Behavior = {
  IDLE: 0,
  WANDER: 1,
  GOTO: 2,
  FOLLOW_HOST: 3,
  IN_QUEUE: 4,
} as const;
export type BehaviorType = (typeof Behavior)[keyof typeof Behavior];

/** Emotes y animaciones especiales. */
export const Emote = {
  NONE: 0,
  DANCE: 1,
  JUMP: 2,
  WAVE: 3,
} as const;
export type EmoteType = (typeof Emote)[keyof typeof Emote];

export class PlayerState extends Schema {
  /** Clave en `state.players`. Para espectadores es `tt_<userId>`; para el host, `host`. */
  @type("string") avatarId: string = "";
  /** `User.id` de TikTok. Vacío para invitados que entraron solo por la web. */
  @type("string") userId: string = "";
  /** El @handle. Puede cambiar: nunca usarlo como clave. */
  @type("string") uniqueId: string = "";
  @type("string") nickname: string = "";
  /**
   * Foto de perfil del CDN de TikTok. Se refresca con cada evento porque la URL
   * viene firmada y expira (~2 días). Nunca persistirla en la DB: guardar el userId
   * y volver a pedirla.
   */
  @type("string") avatarUrl: string = "";

  @type("number") x: number = 0;
  @type("number") y: number = 0;
  /** 0 abajo · 1 izquierda · 2 derecha · 3 arriba. */
  @type("uint8") dir: number = 0;
  @type("boolean") moving: boolean = false;

  @type("boolean") isHost: boolean = false;
  /** true = lo maneja un navegador conectado; false = lo mueve la IA del servidor. */
  @type("boolean") controlled: boolean = false;
  @type("uint8") behavior: number = Behavior.IDLE;

  /** Emote actual y timestamp hasta el que dura (epoch ms). */
  @type("uint8") emote: number = Emote.NONE;
  @type("number") emoteUntil: number = 0;

  /** Posición en la fila para hablar: -1 = no está en fila, 0 = hablando, 1..N = esperando. */
  @type("int16") queuePos: number = -1;

  /** Zona de votación en la que está parado: "" | "a" | "b". */
  @type("string") voteZone: string = "";

  /** Destino nombrado hacia donde camina (id de PLACES). */
  @type("string") targetPlace: string = "";

  /** Color del avatar, derivado del userId o personalizado con !color. */
  @type("uint32") tint: number = 0xffffff;

  @type("string") zone: string = "plaza";
  @type("uint32") money: number = 0;
  @type("uint8") energy: number = 100;
  @type("uint8") hunger: number = 100;
  @type("uint8") wanted: number = 0;
}
