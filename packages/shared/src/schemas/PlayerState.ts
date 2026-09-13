import { Schema, type } from "@colyseus/schema";

/** Qué está haciendo el avatar. El cliente lo usa para elegir la animación. */
export const Behavior = {
  IDLE: 0,
  WANDER: 1,
  GOTO: 2,
  FOLLOW_HOST: 3,
} as const;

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

  /** Color del avatar, derivado del userId para que cada persona se reconozca. */
  @type("uint32") tint: number = 0xffffff;

  @type("string") zone: string = "plaza";
  @type("uint32") money: number = 0;
  @type("uint8") energy: number = 100;
  @type("uint8") hunger: number = 100;
  @type("uint8") wanted: number = 0;
}
