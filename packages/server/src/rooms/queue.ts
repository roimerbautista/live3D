import { Behavior, PlayerState, WorldState } from "@live3d/shared";

const SPEAKING_DURATION_MS = 30_000;
const QUEUE_SLOT_DISTANCE = 32;
const QUEUE_START_OFFSET = 56;

export class QueueManager {
  /**
   * Agrega un avatar a la fila para hablar.
   */
  addToQueue(
    world: WorldState,
    avatarId: string,
    player: PlayerState,
    commentText?: string
  ): boolean {
    const existingIndex = world.queue.order.indexOf(avatarId);
    if (existingIndex !== -1) {
      // Si ya está en la fila y es el que habla, actualizamos su comentario grande
      if (existingIndex === 0 && commentText) {
        world.queue.speakingText = commentText;
      }
      return false;
    }

    world.queue.order.push(avatarId);
    const newIndex = world.queue.order.length - 1;

    player.queuePos = newIndex;
    player.behavior = Behavior.IN_QUEUE;

    // Si la fila estaba vacía, toma la palabra de inmediato
    if (newIndex === 0) {
      this.activateSpeaker(world, avatarId, player, commentText);
    }

    return true;
  }

  /**
   * Avanza la fila al siguiente participante.
   */
  advanceQueue(world: WorldState, players: Map<string, PlayerState>): void {
    if (world.queue.order.length === 0) return;

    // 1. Quitar al orador actual
    const prevId = world.queue.order.shift();
    if (prevId) {
      const prevPlayer = players.get(prevId);
      if (prevPlayer) {
        prevPlayer.queuePos = -1;
        if (prevPlayer.behavior === Behavior.IN_QUEUE) {
          prevPlayer.behavior = Behavior.WANDER;
        }
      }
    }

    // 2. Activar al nuevo orador si hay alguien
    if (world.queue.order.length > 0) {
      const nextId = world.queue.order[0]!;
      const nextPlayer = players.get(nextId);
      if (nextPlayer) {
        this.activateSpeaker(world, nextId, nextPlayer);
      } else {
        // Si el siguiente no existe en el mapa de jugadores, avanzamos recursivamente
        this.advanceQueue(world, players);
        return;
      }
    } else {
      world.queue.speakingId = "";
      world.queue.speakingNickname = "";
      world.queue.speakingUniqueId = "";
      world.queue.speakingAvatarUrl = "";
      world.queue.speakingText = "";
      world.queue.speakingUntil = 0;
    }

    // 3. Reindexar posiciones de todos los que esperan
    this.reindexQueue(world, players);
  }

  /**
   * Remueve a un avatar de la fila (si se va o se desconecta).
   */
  removeFromQueue(world: WorldState, avatarId: string, players: Map<string, PlayerState>): void {
    const idx = world.queue.order.indexOf(avatarId);
    if (idx === -1) return;

    if (idx === 0) {
      this.advanceQueue(world, players);
    } else {
      world.queue.order.splice(idx, 1);
      this.reindexQueue(world, players);
    }
  }

  /**
   * Chequea expiración del tiempo del orador en cada tick.
   */
  tick(world: WorldState, players: Map<string, PlayerState>, now: number): void {
    if (world.queue.speakingId && world.queue.speakingUntil > 0 && now >= world.queue.speakingUntil) {
      this.advanceQueue(world, players);
    }
  }

  /**
   * Calcula el punto del mapa donde debe pararse cada persona de la fila
   * formando una fila ordenada frente al host.
   */
  getQueueSlotPosition(
    queuePos: number,
    hostX: number,
    hostY: number,
    hostDir: number
  ): { x: number; y: number } {
    const dist = QUEUE_START_OFFSET + Math.max(0, queuePos) * QUEUE_SLOT_DISTANCE;

    // Dirección hacia la que mira el host:
    // 0: abajo -> la fila se forma hacia abajo
    // 1: izquierda -> la fila se forma hacia la izquierda
    // 2: derecha -> la fila se forma hacia la derecha
    // 3: arriba -> la fila se forma hacia arriba
    switch (hostDir) {
      case 0: // abajo
        return { x: hostX, y: hostY + dist };
      case 1: // izquierda
        return { x: hostX - dist, y: hostY };
      case 2: // derecha
        return { x: hostX + dist, y: hostY };
      case 3: // arriba
      default:
        return { x: hostX, y: hostY - dist };
    }
  }

  private activateSpeaker(
    world: WorldState,
    avatarId: string,
    player: PlayerState,
    commentText?: string
  ): void {
    world.queue.speakingId = avatarId;
    world.queue.speakingNickname = player.nickname || player.uniqueId;
    world.queue.speakingUniqueId = player.uniqueId;
    world.queue.speakingAvatarUrl = player.avatarUrl || "";
    world.queue.speakingText = commentText || world.queue.speakingText || "";
    world.queue.speakingUntil = Date.now() + SPEAKING_DURATION_MS;
    player.queuePos = 0;
  }

  private reindexQueue(world: WorldState, players: Map<string, PlayerState>): void {
    for (let i = 0; i < world.queue.order.length; i++) {
      const id = world.queue.order[i]!;
      const p = players.get(id);
      if (p) p.queuePos = i;
    }
  }
}
