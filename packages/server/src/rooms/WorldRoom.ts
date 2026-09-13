import { Room, Client, StepContext } from "colyseus";
import { WorldState, PlayerState, MoveIntent } from "@live3d/shared";

/** Tamaño del mundo en píxeles. Fase 4 lo reemplaza por los límites del mapa de Tiled. */
const WORLD_WIDTH = 800;
const WORLD_HEIGHT = 600;

/** Píxeles por segundo. Al ir por tick, no depende de los FPS del cliente. */
const WALK_SPEED = 180;

/** 20 Hz, el tickrate fijo del servidor (ver docs/ARCHITECTURE.md). */
const TICK_RATE = 20;

export class WorldRoom extends Room<{ state: WorldState }> {
  maxClients = 250;

  /** Última intención de movimiento recibida por sessionId. Se aplica en el tick, no al recibirla. */
  private intents = new Map<string, MoveIntent>();

  onCreate(_options: any) {
    this.state = new WorldState();
    console.log("room created: WorldRoom initialized");

    // El cliente manda intención, no resultado. Guardamos la última y listo:
    // aplicar el movimiento acá haría que la velocidad dependiera de los FPS
    // del cliente (un monitor de 144 Hz caminaría al doble que uno de 60).
    this.onMessage("move", (client, data: MoveIntent) => {
      this.intents.set(client.sessionId, {
        x: clampAxis(data?.x),
        y: clampAxis(data?.y),
      });
    });

    // Timestep FIJO, no intervalo medido: cada paso avanza exactamente 1/TICK_RATE s.
    // Así la simulación es determinista y el cliente puede predecir con el mismo dt.
    this.setFixedTimestep((ctx) => this.update(ctx), TICK_RATE);
  }

  private update({ dt }: StepContext) {
    for (const [sessionId, intent] of this.intents) {
      const player = this.state.players.get(sessionId);
      if (!player) {
        this.intents.delete(sessionId);
        continue;
      }

      let { x: dx, y: dy } = intent;
      if (dx === 0 && dy === 0) continue;

      // Normalizar: sin esto, moverse en diagonal es un 41% más rápido.
      const len = Math.hypot(dx, dy);
      dx /= len;
      dy /= len;

      player.x = clamp(player.x + dx * WALK_SPEED * dt, 0, WORLD_WIDTH);
      player.y = clamp(player.y + dy * WALK_SPEED * dt, 0, WORLD_HEIGHT);
      player.dir = directionFrom(dx, dy);
    }
  }

  onJoin(client: Client, options?: any) {
    console.log(`Player joined: ${client.sessionId}`);
    const player = new PlayerState();
    player.userId = options?.userId || client.sessionId;
    player.uniqueId = options?.uniqueId || `guest_${client.sessionId.slice(0, 4)}`;
    player.nickname = options?.nickname || player.uniqueId;
    player.x = WORLD_WIDTH / 2;
    player.y = WORLD_HEIGHT / 2;
    player.isHost = isHostToken(options?.token);

    this.state.players.set(client.sessionId, player);
  }

  onLeave(client: Client, _code?: number) {
    console.log(`Player left: ${client.sessionId}`);
    this.state.players.delete(client.sessionId);
    this.intents.delete(client.sessionId);
  }

  onDispose() {
    console.log("WorldRoom disposed");
  }
}

/**
 * Sin el chequeo de token vacío, con HOST_TOKEN sin definir en el .env
 * `undefined === undefined` da true y TODOS entran como host.
 */
function isHostToken(token: unknown): boolean {
  const expected = process.env.HOST_TOKEN;
  if (!expected || typeof token !== "string" || token.length === 0) return false;
  return token === expected;
}

function clampAxis(value: unknown): -1 | 0 | 1 {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return value > 0 ? 1 : value < 0 ? -1 : 0;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/** 0 abajo · 1 izquierda · 2 derecha · 3 arriba (orden clásico de spritesheet top-down). */
function directionFrom(dx: number, dy: number): number {
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 1 : 2;
  return dy < 0 ? 3 : 0;
}
