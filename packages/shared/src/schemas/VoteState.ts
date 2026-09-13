import { Schema, type } from "@colyseus/schema";

export class VoteState extends Schema {
  /** Indica si hay una votación activa en curso. */
  @type("boolean") active: boolean = false;

  /** Pregunta o título de la votación. */
  @type("string") question: string = "";

  /** Etiqueta de la opción A (ej. "SI", "Helado", "Plaza"). */
  @type("string") labelA: string = "";

  /** Etiqueta de la opción B (ej. "NO", "Pizza", "Escenario"). */
  @type("string") labelB: string = "";

  /** ID del lugar en PLACES asignado a la opción A. */
  @type("string") placeA: string = "";

  /** ID del lugar en PLACES asignado a la opción B. */
  @type("string") placeB: string = "";

  /** Cantidad de personas paradas en la zona A. */
  @type("uint16") countA: number = 0;

  /** Cantidad de personas paradas en la zona B. */
  @type("uint16") countB: number = 0;

  /** Timestamp en el que termina la votación (epoch ms). */
  @type("number") endsAt: number = 0;

  /** Ganador una vez finalizada la votación ("a" | "b" | "empate" | ""). */
  @type("string") winner: string = "";
}
