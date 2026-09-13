import fs from "node:fs";
import path from "node:path";
import { Room, Client, StepContext } from "colyseus";
import { liveBus } from "../live-bus.js";
import {
  Behavior,
  Emote,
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
  filterProfanity,
  truncateText,
  parseCommand,
  type BubbleMessage,
  type LiveEvent,
} from "@live3d/shared";
import { QueueManager } from "./queue.js";
import { VotingManager } from "./voting.js";

/** Comandos que solo puede ejecutar el host. */
const HOST_ONLY_COMMANDS = new Set(["siguiente", "votar", "limpiar"]);

/** Radio del avatar para la colisión. */
const AVATAR_RADIUS = 11;

/** Distancia mínima entre avatares antes de que se empujen. */
const PERSONAL_SPACE = 34;
const SEPARATION_STRENGTH = 4;
const SEPARATION_CELL = 32;

/** Distancia ideal a la que te sigue la gente cuando usa !seguirme */
const FOLLOW_MIN_DISTANCE = 40;
const FOLLOW_MAX_DISTANCE = 90;

/**
 * Sin eventos por este tiempo, el avatar se va. Configurable por .env.
 *
 * 3 minutos, no 10: TikTok no avisa cuándo alguien se va del live, así que el único
 * indicio de que se fue es que deje de dar señales. Con 10 minutos la plaza se
 * llenaba de gente que ya no estaba mirando.
 */
const DEFAULT_IDLE_MINUTES = 3;

/**
 * Qué eventos hacen aparecer a alguien por primera vez.
 *
 * `join` queda AFUERA a propósito: en TikTok ese evento se dispara con solo pasar por
 * el live deslizando el feed, y es el más frecuente de todos. Esa gente no está
 * mirando — aparecía igual y se quedaba ocupando la plaza.
 *
 * Los que sí cuentan son actos deliberados: comentar, dar like, seguir, compartir,
 * regalar. Un `join` de alguien que YA tiene avatar sí lo mantiene vivo: significa
 * que volvió.
 */
const SPAWN_EVENTS = new Set(["chat", "like", "follow", "share", "gift"]);

/**
 * Tope duro de avatares. Aunque todos participen, más que esto no entra en pantalla:
 * los nombres se superponen y no se entiende nada. Cuando se pasa, se van los que
 * hace más tiempo que no dan señales.
 */
const DEFAULT_MAX_AVATARS = 80;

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

  private queueManager = new QueueManager();
  private votingManager = new VotingManager();

  private bannedWords: string[] = [];
  private bannedUsers = new Set<string>();

  private idleMs = DEFAULT_IDLE_MINUTES * 60_000;
  private maxAvatars = DEFAULT_MAX_AVATARS;
  private unsubscribeLive?: () => void;

  onCreate(_options: any) {
    this.state = new WorldState();

    const configured = Number(process.env.IDLE_DESPAWN_MINUTES);
    if (Number.isFinite(configured) && configured > 0) this.idleMs = configured * 60_000;

    const maxCfg = Number(process.env.MAX_AVATARS);
    if (Number.isFinite(maxCfg) && maxCfg > 0) this.maxAvatars = maxCfg;

    this.loadBannedWords();

    console.log("room created: WorldRoom initialized");

    this.onMessage("move", (client, data: MoveIntent) => {
      const avatarId = this.sessionToAvatar.get(client.sessionId);
      if (!avatarId) return;
      this.intents.set(avatarId, { x: clampAxis(data?.x), y: clampAxis(data?.y) });
    });

    // Atajos de control para el Host desde el teclado de la vista de juego
    this.onMessage("host_next", (client) => {
      if (this.isHostClient(client.sessionId)) {
        this.queueManager.advanceQueue(this.state, this.state.players);
      }
    });

    this.onMessage("host_vote", (client, payload: any) => {
      if (this.isHostClient(client.sessionId)) {
        const question = payload?.question || "¿Qué hacemos?";
        const labelA = payload?.labelA || "Plaza";
        const placeA = payload?.placeA || "fuente";
        const labelB = payload?.labelB || "Escenario";
        const placeB = payload?.placeB || "escenario";
        this.votingManager.startVote(this.state, question, labelA, placeA, labelB, placeB, 30);
      }
    });

    this.onMessage("host_clear", (client) => {
      if (this.isHostClient(client.sessionId)) {
        this.broadcast("clear_bubbles");
      }
    });

    this.setFixedTimestep((ctx) => this.update(ctx), TICK_RATE);
    this.clock.setInterval(() => this.despawnIdle(), 30_000);

    // Acá es donde el live se vuelve mundo.
    this.unsubscribeLive = liveBus.subscribe((event) => this.handleLiveEvent(event));
  }

  private loadBannedWords(): void {
    try {
      const wordsPath = path.resolve(process.cwd(), "../../config/palabras.json");
      if (fs.existsSync(wordsPath)) {
        const content = fs.readFileSync(wordsPath, "utf-8");
        this.bannedWords = JSON.parse(content);
      }
    } catch {
      // Fallback a lista básica de shared si el archivo no está
      this.bannedWords = [];
    }
  }

  private isHostClient(sessionId: string): boolean {
    const avatarId = this.sessionToAvatar.get(sessionId);
    if (!avatarId) return false;
    const player = this.state.players.get(avatarId);
    return player?.isHost === true;
  }

  // ---------------------------------------------------------------- eventos de TikTok

  /**
   * Punto de entrada de todo lo que pasa en el live. Cualquier evento de una persona
   * la hace aparecer (o la mantiene viva): comentar, entrar, dar like, seguir, regalar.
   */
  handleLiveEvent(event: LiveEvent): void {
    if (!event.userId) return;
    if (this.bannedUsers.has(event.userId)) return;

    const avatarId = `tt_${event.userId}`;
    let player = this.state.players.get(avatarId);

    if (!player) {
      // Solo participar de verdad te hace aparecer. Pasar por el live, no.
      if (!SPAWN_EVENTS.has(event.type)) return;

      player = this.spawnAvatar(avatarId, {
        userId: event.userId,
        uniqueId: event.uniqueId,
        nickname: event.nickname || event.uniqueId || "anónimo",
        avatarUrl: event.avatarUrl,
      });
    } else {
      if (event.uniqueId && player.uniqueId !== event.uniqueId) player.uniqueId = event.uniqueId;
      if (event.nickname && player.nickname !== event.nickname) player.nickname = event.nickname;
      if (event.avatarUrl && player.avatarUrl !== event.avatarUrl) player.avatarUrl = event.avatarUrl;
    }

    const brain = this.brains.get(avatarId);
    if (brain) brain.lastSeen = Date.now();

    // Procesar comentarios
    if (event.type === "chat" && typeof event.payload?.comment === "string") {
      this.processChatMessage(avatarId, player, event.payload.comment, event.userId);
    }
  }

  private processChatMessage(
    avatarId: string,
    player: PlayerState,
    rawComment: string,
    userId: string
  ): void {
    // Igualdad estricta, nunca `includes`: con substring, un userId de TikTok que
    // contuviera al del host lo convertía en host. Y si la variable quedaba vacía,
    // `"".includes("")` es true para todos.
    const hostId = process.env.HOST_TIKTOK_USER_ID;
    const isHostComment = (!!hostId && userId === hostId) || player.isHost;

    const command = parseCommand(rawComment, isHostComment);

    if (command) {
      this.executeCommand(avatarId, player, command, rawComment, isHostComment);
      return;
    }

    // No es comando: es chat normal para burbujas
    const moderated = filterProfanity(rawComment, this.bannedWords);
    const cleanText = truncateText(moderated.clean, 60);
    if (!cleanText) return;

    // Si está en la fila y es el orador principal, actualizar su panel
    if (this.state.queue.speakingId === avatarId) {
      this.state.queue.speakingText = cleanText;
    }

    // Calcular tamaño y duración según la distancia al host
    const host = this.findHostPlayer();
    let size: "s" | "m" | "l" = "m";
    let ms = 5000;

    if (host) {
      const dist = Math.hypot(player.x - host.x, player.y - host.y);
      if (dist < 120) {
        size = "l";
        ms = 8000;
      } else if (dist <= 320) {
        size = "m";
        ms = 5000;
      } else {
        size = "s";
        ms = 3000;
      }
    }

    const bubbleMsg: BubbleMessage = {
      avatarId,
      nickname: player.nickname || player.uniqueId,
      text: cleanText,
      size,
      ms,
    };

    this.broadcast("bubble", bubbleMsg);
  }

  private executeCommand(
    avatarId: string,
    player: PlayerState,
    command: ReturnType<typeof parseCommand>,
    rawComment: string,
    isHost = false
  ): void {
    if (!command) return;

    // Segunda barrera, a propósito. El parser ya filtra, pero este método también se
    // llama desde las teclas del host, y un permiso que se controla en un solo lugar
    // es un permiso que se pierde en el próximo refactor.
    if (HOST_ONLY_COMMANDS.has(command.type) && !isHost) {
      console.warn(`[world] ${avatarId} intentó "${command.type}" sin ser host`);
      return;
    }

    const now = Date.now();

    switch (command.type) {
      case "ir": {
        const target = PLACES.find((p) => p.id === command.placeId) || PLACES[0]!;
        player.behavior = Behavior.GOTO;
        player.targetPlace = target.id;
        const brain = this.brains.get(avatarId);
        if (brain) {
          const spot = randomPointIn(target.x, target.y, Math.min(target.radius, 40));
          brain.targetX = spot.x;
          brain.targetY = spot.y;
          brain.pauseUntil = 0;
        }
        break;
      }

      case "seguirme": {
        player.behavior = Behavior.FOLLOW_HOST;
        player.targetPlace = "";
        break;
      }

      case "parar": {
        player.behavior = Behavior.WANDER;
        player.targetPlace = "";
        const brain = this.brains.get(avatarId);
        if (brain) brain.pauseUntil = now + 4000;
        break;
      }

      case "bailar": {
        player.emote = Emote.DANCE;
        player.emoteUntil = now + 6000;
        break;
      }

      case "saltar": {
        player.emote = Emote.JUMP;
        player.emoteUntil = now + 4000;
        break;
      }

      case "saludar": {
        player.emote = Emote.WAVE;
        player.emoteUntil = now + 4000;
        break;
      }

      case "color": {
        player.tint = command.color;
        break;
      }

      case "fila": {
        this.queueManager.addToQueue(this.state, avatarId, player, truncateText(rawComment, 60));
        break;
      }

      case "siguiente": {
        this.queueManager.advanceQueue(this.state, this.state.players);
        break;
      }

      case "votar": {
        this.votingManager.startVote(
          this.state,
          command.question,
          command.labelA,
          command.placeA,
          command.labelB,
          command.placeB,
          command.durationSec
        );
        break;
      }

      case "limpiar": {
        this.broadcast("clear_bubbles");
        break;
      }
    }
  }

  private findHostPlayer(): PlayerState | undefined {
    for (const player of this.state.players.values()) {
      if (player.isHost) return player;
    }
    return undefined;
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
      if (!this.isDespawnable(avatarId)) continue;
      if (brain.lastSeen > cutoff) continue;
      this.removeAvatar(avatarId);
      removed++;
    }

    removed += this.enforceMaxAvatars();
    if (removed > 0) {
      console.log(`[world] se fueron ${removed} inactivos - quedan ${this.state.players.size}`);
    }
  }

  /**
   * Si hay mas avatares que el tope, saca a los que hace mas tiempo que no participan.
   *
   * El tope es lo que garantiza que la pantalla siga siendo legible por mucha
   * audiencia que haya: el timeout solo no alcanza si entra gente mas rapido de lo
   * que se va, que es justo lo que pasa en un live con cientos de espectadores.
   */
  private enforceMaxAvatars(): number {
    const excess = this.state.players.size - this.maxAvatars;
    if (excess <= 0) return 0;

    const candidatos = [...this.brains.entries()]
      .filter(([avatarId]) => this.isDespawnable(avatarId))
      .sort((a, b) => a[1].lastSeen - b[1].lastSeen);

    let removed = 0;
    for (const [avatarId] of candidatos) {
      if (removed >= excess) break;
      this.removeAvatar(avatarId);
      removed++;
    }
    return removed;
  }

  /** El host y quien este conectado desde el navegador nunca se van solos. */
  private isDespawnable(avatarId: string): boolean {
    const player = this.state.players.get(avatarId);
    if (!player) return false;
    return !player.isHost && !player.controlled;
  }

  private removeAvatar(avatarId: string): void {
    this.queueManager.removeFromQueue(this.state, avatarId, this.state.players);
    this.state.players.delete(avatarId);
    this.brains.delete(avatarId);
    this.intents.delete(avatarId);
  }

  // ---------------------------------------------------------------------- simulación

  private update({ dt }: StepContext) {
    const now = Date.now();
    const host = this.findHostPlayer();

    // Actualizar oradores de fila y votaciones activas
    this.queueManager.tick(this.state, this.state.players, now);
    this.votingManager.tick(this.state, this.state.players, now);

    for (const [avatarId, player] of this.state.players) {
      // Limpiar emotes expirados
      if (player.emote !== Emote.NONE && player.emoteUntil > 0 && now >= player.emoteUntil) {
        player.emote = Emote.NONE;
        player.emoteUntil = 0;
      }

      if (player.controlled) {
        this.stepControlled(avatarId, player, dt);
      } else {
        switch (player.behavior) {
          case Behavior.FOLLOW_HOST:
            if (host && host !== player) {
              this.stepFollowHost(avatarId, player, dt, host);
            } else {
              this.stepWander(avatarId, player, dt, now);
            }
            break;

          case Behavior.GOTO:
            this.stepGoto(avatarId, player, dt, now);
            break;

          case Behavior.IN_QUEUE:
            if (host) {
              this.stepInQueue(avatarId, player, dt, host);
            } else {
              this.stepWander(avatarId, player, dt, now);
            }
            break;

          case Behavior.WANDER:
          default:
            this.stepWander(avatarId, player, dt, now);
            break;
        }
      }
    }

    this.separate();
  }

  /**
   * IA para seguir al host manteniendo distancia y sin apelotonarse.
   */
  private stepFollowHost(avatarId: string, player: PlayerState, dt: number, host: PlayerState): void {
    const dx = host.x - player.x;
    const dy = host.y - player.y;
    const dist = Math.hypot(dx, dy);

    if (dist < FOLLOW_MIN_DISTANCE) {
      player.moving = false;
      return;
    }

    // Se mueve hacia el host si está más lejos que el radio mínimo
    const speed = dist > FOLLOW_MAX_DISTANCE ? HOST_SPEED : WALK_SPEED;
    this.moveBy(player, (dx / dist) * speed * dt, (dy / dist) * speed * dt);
    player.moving = true;
  }

  /**
   * IA para caminar hacia un lugar específico (!ir <lugar>).
   */
  private stepGoto(avatarId: string, player: PlayerState, dt: number, now: number): void {
    const brain = this.brains.get(avatarId);
    if (!brain) return;

    const dx = brain.targetX - player.x;
    const dy = brain.targetY - player.y;
    const dist = Math.hypot(dx, dy);

    if (dist < 12) {
      // Llegó a su destino: pasa a pasear cerca de esa zona
      player.behavior = Behavior.WANDER;
      brain.pauseUntil = now + randomInt(2000, 5000);
      player.moving = false;
      return;
    }

    this.moveBy(player, (dx / dist) * WALK_SPEED * dt, (dy / dist) * WALK_SPEED * dt);
    player.moving = true;
  }

  /**
   * IA para acomodarse en su posición de la fila frente al host.
   */
  private stepInQueue(avatarId: string, player: PlayerState, dt: number, host: PlayerState): void {
    const targetPos = this.queueManager.getQueueSlotPosition(
      player.queuePos,
      host.x,
      host.y,
      host.dir
    );

    const dx = targetPos.x - player.x;
    const dy = targetPos.y - player.y;
    const dist = Math.hypot(dx, dy);

    if (dist < 6) {
      player.moving = false;
      // Orientarse hacia el host
      const toHostX = host.x - player.x;
      const toHostY = host.y - player.y;
      if (Math.abs(toHostX) > Math.abs(toHostY)) player.dir = toHostX < 0 ? 1 : 2;
      else player.dir = toHostY < 0 ? 3 : 0;
      return;
    }

    this.moveBy(player, (dx / dist) * WALK_SPEED * dt, (dy / dist) * WALK_SPEED * dt);
    player.moving = true;
  }

  /**
   * Empuja suavemente a los avatares que quedaron encima de otro.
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
      Object.assign(brain, pickWanderTarget());
      brain.pauseUntil = now + randomInt(1500, 6000);
      player.moving = false;
      return;
    }

    this.moveBy(player, (dx / dist) * WALK_SPEED * dt, (dy / dist) * WALK_SPEED * dt);
    player.moving = true;
  }

  /**
   * Mueve con colisión por eje.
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

    this.queueManager.removeFromQueue(this.state, avatarId, this.state.players);

    if (player.userId && !player.isHost) {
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
