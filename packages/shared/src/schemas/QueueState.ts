import { Schema, ArraySchema, type } from "@colyseus/schema";

export class QueueState extends Schema {
  /** Lista de avatarIds en orden de llegada a la fila. */
  @type(["string"]) order = new ArraySchema<string>();

  /** AvatarId de la persona que tiene la palabra en este momento. */
  @type("string") speakingId: string = "";

  /** Último comentario del que está hablando, para mostrarlo en grande. */
  @type("string") speakingText: string = "";

  /** Nickname del que está hablando. */
  @type("string") speakingNickname: string = "";

  /** @handle del que está hablando. */
  @type("string") speakingUniqueId: string = "";

  /** Foto de perfil del que está hablando. */
  @type("string") speakingAvatarUrl: string = "";

  /** Timestamp hasta el que tiene la palabra (epoch ms). 0 = sin límite o no activo. */
  @type("number") speakingUntil: number = 0;
}
