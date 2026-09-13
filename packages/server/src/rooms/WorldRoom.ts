import { Room, Client, StepContext } from "colyseus";
import { liveBus } from "../live-bus.js";
import {
  Behavior,
  HOST_SPEED,
  MoveIntent,
  PLACES,
  PlayerState,
  SOLIDS,
  SPAWN,
  TICK_RATE,
  WALK_SPEED,
  WORLD_HEIGHT,
  WORLD_PADDING,
  WORLD_WIDTH,
  WorldState,
  type LiveEvent,
} from "@live3d/shared";

/** Radio del avatar para la colisión. */
const AVATAR_RADIUS = 11;

/** Distancia mínima entre avatares antes de que se empujen. */
const PERSONAL_SPACE = 34;
/**
 * Píxeles de corrección por tick. Tiene que competir contra la caminata
 * (WALK_SPEED/TICK_RATE = 6.5 px por tick): más bajo y se atraviesan igual mientras
 * caminan. Más alto que esto y se ve como temblor.
 */
const SEPARATION_STRENGTH = 4;
/** Lado de la celda de la grilla espacial. Cerca de PERSONAL_SPACE es lo óptimo. */
const SEPARATION_CELL = 32;

/** Sin eventos por este tiempo, el avatar se va. Configurable por .env. */
const DEFAULT_IDLE_MINUTES = 10;

/** Estado de la IA de cada avatar no controlado. No va al state: el cliente no lo necesita. */
interface WanderBrain {
  targetX: number;
  targetY: number;
  /** Epoch ms hasta el que se queda quieto antes de elegir otro destino. */
  pauseUntil: number;
  lastSeen: number;
}

export class WorldRoom extends Room<{ state: WorldState }> {
  maxClients = 250;

  /** Intención de movimiento por avatarId. Se aplica en el tick, no al recibirla. */
  private intents = new Map<string, MoveIntent>();
  /** Qué avatar maneja cada navegador conectado. */
  private sessionToAvatar = new Map<string, string>();
  private brains = new Map<string, WanderBrain>();

  private idleMs = DEFAULT_IDLE_MINUTES * 60_000;
  private unsubscribeLive?: () => void;

  onCreate(_options: any) {
    this.state = new WorldState();

    const configured = Number(process.env.IDLE_DESPAWN_MINUTES);
    if (Number.isFinite(configured) && configured > 0) this.idleMs = configured * 60_000;

    console.log("room created: WorldRoom initialized");

    this.onMessage("move", (client, data: MoveIntent) => {
      const avatarId = this.sessionToAvatar.get(client.sessionId);
      if (!avatarId) return;
      this.intents.set(avatarId, { x: clampAxis(data?.x), y: clampAxis(data?.y) });
    });

    this.setFixedTimestep((ctx) => this.update(ctx), TICK_RATE);
    this.clock.setInterval(() => this.despawnIdle(), 30_000);

    // Acá es donde el live se vuelve mundo.
    this.unsubscribeLive = liveBus.subscribe((event) => this.handleLiveEvent(event));
  }

  // ---------------------------------------------------------------- eventos de TikTok

  /**
   * Punto de entrada de todo lo que pasa en el live. Cualquier evento de una persona
   * la hace aparecer (o la mantiene viva): comentar, entrar, dar like, seguir, regalar.
   */
  handleLiveEvent(event: LiveEvent): void {
    if (!event.userId) return;

    const avatarId = `tt_${event.userId}`;
    let player = this.state.players.get(avatarId);

    if (!player) {
      player = this.spawnAvatar(avatarId, {
        userId: event.userId,
        uniqueId: event.uniqueId,
        nickname: event.nickname || event.uniqueId || "anónimo",
        avatarUrl: event.avatarUrl,
      });
    } else {
      // Se pudo cambiar el @handle o el nombre: la clave sigue siendo el userId.
      if (event.uniqueId && player.uniqueId !== event.uniqueId) player.uniqueId = event.uniqueId;
      if (event.nickname && player.nickname !== event.nickname) player.nickname = event.nickname;
      // La URL de la foto viene firmada y vence: refrescarla mientras dure el live.
      if (event.avatarUrl && player.avatarUrl !== event.avatarUrl) player.avatarUrl = event.avatarUrl;
    }

    const brain = this.brains.get(avatarId);
    if (brain) brain.lastSeen = Date.now();
  }

  private spawnAvatar(
    avatarId: string,
    identity: { userId: string; uniqueId: string; nickname: string; avatarUrl?: string }
  ): PlayerState {
    const player = new PlayerState();
    player.avatarId = avatarId;
    player.userId = identity.userId;
    player.uniqueId = identity.uniqueId;
    player.nickname = identity.nickname;
    player.avatarUrl = identity.avatarUrl ?? "";
    player.tint = colorFromId(identity.userId || avatarId);
    player.controlled = false;
    player.behavior = Behavior.WANDER;

    const spot = randomPointIn(SPAWN.x, SPAWN.y, SPAWN.radius);
    player.x = spot.x;
    player.y = spot.y;

    this.state.players.set(avatarId, player);
    this.brains.set(avatarId, {
      ...pickWanderTarget(),
      pauseUntil: Date.now() + randomInt(0, 3000),
      lastSeen: Date.now(),
    });

    return player;
  }

  /** Se van los que llevan rato sin dar señales. Nunca el host ni los que están conectados. */
  private despawnIdle(): void {
    const cutoff = Date.now() - this.idleMs;
    let removed = 0;

    for (const [avatarId, brain] of this.brains) {
      const player = this.state.players.get(avatarId);
      if (!player || player.isHost || player.controlled) continue;
      if (brain.lastSeen > cutoff) continue;

      this.state.players.delete(avatarId);
      this.brains.delete(avatarId);
      this.intents.delete(avatarId);
      removed++;
    }

    if (removed > 0) console.log(`[world] ${removed} avatares inactivos se fueron`);
  }

  // ---------------------------------------------------------------------- simulación

  private update({ dt }: StepContext) {
    const now = Date.now();

    for (const [avatarId, player] of this.state.players) {
      if (player.controlled) {
        this.stepControlled(avatarId, player, dt);
      } else {
        this.stepWander(avatarId, player, dt, now);
      }
    }

    this.separate();
  }

  /**
   * Empuja suavemente a los avatares que quedaron encima de otro.
   *
   * Sin esto se apilan en el mismo punto y los nombres se superponen hasta ser
   * ilegibles — que es justo lo que se ve en pantalla en el live.
   *
   * Va por grilla espacial: comparar todos contra todos serían 62.500 pares por tick
   * con 250 avatares. Así solo se comparan los que están en celdas vecinas.
   */
  private separate(): void {
    const grid = new Map<string, PlayerState[]>();

    for (const player of this.state.players.values()) {
      const key = `${Math.floor(player.x / SEPARATION_CELL)},${Math.floor(player.y / SEPARATION_CELL)}`;
      const cell = grid.get(key);
      if (cell) cell.push(player);
      else grid.set(key, [player]);
    }

    for (const player of this.state.players.values()) {
      const cx = Math.floor(player.x / SEPARATION_CELL);
      const cy = Math.floor(player.y / SEPARATION_CELL);

      let pushX = 0;
      let pushY = 0;

      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const cell = grid.get(`${cx + ox},${cy + oy}`);
          if (!cell) continue;

          for (const other of cell) {
            if (other === player) continue;
            const dx = player.x - other.x;
            const dy = player.y - other.y;
            const distSq = dx * dx + dy * dy;
            if (distSq >= PERSONAL_SPACE * PERSONAL_SPACE) continue;

            // Exactamente encima: los desempatamos con un empujón al azar.
            if (distSq < 0.01) {
              const angle = Math.random() * Math.PI * 2;
              pushX += Math.cos(angle);
              pushY += Math.sin(angle);
              continue;
            }

            const dist = Math.sqrt(distSq);
            const force = (PERSONAL_SPACE - dist) / PERSONAL_SPACE;
            pushX += (dx / dist) * force;
            pushY += (dy / dist) * force;
          }
        }
      }

      if (pushX === 0 && pushY === 0) continue;
      // El host no se deja empujar: si no, la multitud lo corre de donde se paró.
      if (player.isHost) continue;

      const nextX = clamp(player.x + pushX * SEPARATION_STRENGTH, WORLD_PADDING, WORLD_WIDTH - WORLD_PADDING);
      if (!hitsSolid(nextX, player.y)) player.x = nextX;

      const nextY = clamp(player.y + pushY * SEPARATION_STRENGTH, WORLD_PADDING, WORLD_HEIGHT - WORLD_PADDING);
      if (!hitsSolid(player.x, nextY)) player.y = nextY;
    }
  }

  private stepControlled(avatarId: string, player: PlayerState, dt: number): void {
    const intent = this.intents.get(avatarId);
    if (!intent || (intent.x === 0 && intent.y === 0)) {
      player.moving = false;
      return;
    }

    const speed = player.isHost ? HOST_SPEED : WALK_SPEED;
    const len = Math.hypot(intent.x, intent.y);
    this.moveBy(player, (intent.x / len) * speed * dt, (intent.y / len) * speed * dt);
    player.moving = true;
  }

  private stepWander(avatarId: string, player: PlayerState, dt: number, now: number): void {
    const brain = this.brains.get(avatarId);
    if (!brain) return;

    if (now < brain.pauseUntil) {
      player.moving = false;
      return;
    }

    const dx = brain.targetX - player.x;
    const dy = brain.targetY - player.y;
    const dist = Math.hypot(dx, dy);

    if (dist < 6) {
      // Llegó: se queda un rato mirando y después elige otro lado.
      Object.assign(brain, pickWanderTarget());
      brain.pauseUntil = now + randomInt(1500, 6000);
      player.moving = false;
      return;
    }

    this.moveBy(player, (dx / dist) * WALK_SPEED * dt, (dy / dist) * WALK_SPEED * dt);
    player.moving = true;
  }

  /**
   * Mueve con colisión por eje: si el eje X choca, el avatar todavía puede deslizarse
   * por Y. Sin esto se quedan trabados contra las esquinas para siempre.
   */
  private moveBy(player: PlayerState, dx: number, dy: number): void {
    const nextX = clamp(player.x + dx, WORLD_PADDING, WORLD_WIDTH - WORLD_PADDING);
    if (!hitsSolid(nextX, player.y)) player.x = nextX;

    const nextY = clamp(player.y + dy, WORLD_PADDING, WORLD_HEIGHT - WORLD_PADDING);
    if (!hitsSolid(player.x, nextY)) player.y = nextY;

    if (Math.abs(dx) > Math.abs(dy)) player.dir = dx < 0 ? 1 : 2;
    else if (dy !== 0) player.dir = dy < 0 ? 3 : 0;
  }

  // ------------------------------------------------------------------------- clientes

  onJoin(client: Client, options?: any) {
    const isHost = isHostToken(options?.token);
    const avatarId = isHost ? "host" : `web_${client.sessionId}`;

    // Si el host recarga la página, reusamos su avatar en vez de dejar un fantasma.
    let player = this.state.players.get(avatarId);
    if (!player) {
      player = this.spawnAvatar(avatarId, {
        userId: isHost ? "host" : "",
        uniqueId: isHost ? "host" : `guest_${client.sessionId.slice(0, 4)}`,
        nickname: isHost
          ? process.env.HOST_NICKNAME || "Yo"
          : `guest_${client.sessionId.slice(0, 4)}`,
      });
    }

    player.isHost = isHost;
    player.controlled = true;
    player.behavior = Behavior.IDLE;
    if (isHost) {
      player.tint = 0x00d26a;
      player.x = PLACES[0]!.x;
      player.y = PLACES[0]!.y + 140;
    }

    this.sessionToAvatar.set(client.sessionId, avatarId);
    console.log(`[world] ${isHost ? "HOST" : "cliente"} entró: ${avatarId}`);
  }

  onLeave(client: Client, _code?: number) {
    const avatarId = this.sessionToAvatar.get(client.sessionId);
    this.sessionToAvatar.delete(client.sessionId);
    if (!avatarId) return;

    this.intents.delete(avatarId);
    const player = this.state.players.get(avatarId);
    if (!player) return;

    if (player.userId && !player.isHost) {
      // Es un espectador de TikTok que estaba jugando desde la web: vuelve a ser NPC
      // en vez de desaparecer de golpe del mundo.
      player.controlled = false;
      player.behavior = Behavior.WANDER;
      const brain = this.brains.get(avatarId);
      if (brain) brain.lastSeen = Date.now();
    } else {
      this.state.players.delete(avatarId);
      this.brains.delete(avatarId);
    }

    console.log(`[world] salió: ${avatarId}`);
  }

  onDispose() {
    this.unsubscribeLive?.();
    console.log("WorldRoom disposed");
  }
}

// ------------------------------------------------------------------------- helpers

function hitsSolid(x: number, y: number): boolean {
  for (const s of SOLIDS) {
    if (
      x + AVATAR_RADIUS > s.x &&
      x - AVATAR_RADIUS < s.x + s.w &&
      y + AVATAR_RADIUS > s.y &&
      y - AVATAR_RADIUS < s.y + s.h
    ) {
      return true;
    }
  }
  return false;
}

function pickWanderTarget(): { targetX: number; targetY: number } {
  const place = PLACES[Math.floor(Math.random() * PLACES.length)]!;
  for (let i = 0; i < 8; i++) {
    const p = randomPointIn(place.x, place.y, place.radius);
    if (!hitsSolid(p.x, p.y)) return { targetX: p.x, targetY: p.y };
  }
  return { targetX: SPAWN.x, targetY: SPAWN.y };
}

function randomPointIn(cx: number, cy: number, radius: number) {
  const angle = Math.random() * Math.PI * 2;
  const r = Math.sqrt(Math.random()) * radius;
  return {
    x: clamp(cx + Math.cos(angle) * r, WORLD_PADDING, WORLD_WIDTH - WORLD_PADDING),
    y: clamp(cy + Math.sin(angle) * r, WORLD_PADDING, WORLD_HEIGHT - WORLD_PADDING),
  };
}

/**
 * Color estable derivado del userId: la misma persona siempre es del mismo color,
 * en este live y en el de la semana que viene. Tonos pastel para que el nombre
 * blanco se lea encima.
 */
function colorFromId(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0;
  const hue = Math.abs(hash) % 360;
  return hslToHex(hue, 65, 62);
}

function hslToHex(h: number, s: number, l: number): number {
  const sat = s / 100;
  const lig = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sat * Math.min(lig, 1 - lig);
  const f = (n: number) => lig - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const to255 = (v: number) => Math.round(v * 255);
  return (to255(f(0)) << 16) | (to255(f(8)) << 8) | to255(f(4));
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

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
