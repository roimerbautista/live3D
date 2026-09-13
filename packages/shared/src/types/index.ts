export * from "./live.js";

/** Intención de movimiento del cliente. El servidor decide el resultado, no el cliente. */
export interface MoveIntent {
  x: number;
  y: number;
}
