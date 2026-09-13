export * from "./live.js";

/** Intención de movimiento del cliente. El servidor decide el resultado, no el cliente. */
export interface MoveIntent {
  x: number;
  y: number;
}

/** Mensaje efímero de burbuja de chat enviado por el servidor a los clientes. */
export interface BubbleMessage {
  avatarId: string;
  nickname: string;
  text: string;
  size: "s" | "m" | "l";
  ms: number;
}
