import Phaser from "phaser";
import { Client, Room, getStateCallbacks } from "@colyseus/sdk";
import {
  Behavior,
  Emote,
  PLACES,
  SOLIDS,
  TILE_SIZE,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type BubbleMessage,
  type MoveIntent,
  type PlayerState,
  type WorldState,
} from "@live3d/shared";
import { BubbleManager } from "../ui/Bubble.js";
import { ChatFeed } from "../ui/ChatFeed.js";
import { QueuePanel } from "../ui/QueuePanel.js";
import { VotePanel } from "../ui/VotePanel.js";

interface AvatarVisual {
  container: Phaser.GameObjects.Container;
  body: Phaser.GameObjects.Arc;
  label: Phaser.GameObjects.Text;
  initial: Phaser.GameObjects.Text;
  emoteBadge?: Phaser.GameObjects.Text;
  photo?: Phaser.GameObjects.Image;
  size: number;
  requestedUrl?: string;
  targetX: number;
  targetY: number;
  emote: number;
  tint: number;
  /** Epoch ms hasta el que se muestra el nombre por haber comentado recien. */
  nameUntil: number;
}

const LERP = 0.22;
const PHOTO_SIZE = 72;

/**
 * Cuanto queda visible el nombre de alguien despues de que comenta.
 *
 * Con 80 personas en pantalla, 80 carteles de nombre se superponen hasta volverse
 * ilegibles. Los circulos con foto amontonados se ven bien -- parecen una multitud
 * de verdad; el ruido son los nombres. Asi que el nombre se muestra solo de quien
 * esta haciendo algo: comentando, en la fila, siguiendo al host, o parado al lado.
 */
const NAME_VISIBLE_MS = 9000;

/** Radio alrededor del host donde el nombre siempre se ve. */
const NAME_NEAR_HOST = 150;

function makeCircularTexture(scene: Phaser.Scene, sourceKey: string): string {
  const circleKey = `${sourceKey}_round`;
  if (scene.textures.exists(circleKey)) return circleKey;

  const canvas = document.createElement("canvas");
  canvas.width = PHOTO_SIZE;
  canvas.height = PHOTO_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return sourceKey;

  ctx.beginPath();
  ctx.arc(PHOTO_SIZE / 2, PHOTO_SIZE / 2, PHOTO_SIZE / 2, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  const source = scene.textures.get(sourceKey).getSourceImage();
  ctx.drawImage(source as CanvasImageSource, 0, 0, PHOTO_SIZE, PHOTO_SIZE);

  scene.textures.addCanvas(circleKey, canvas);
  return circleKey;
}

export class WorldScene extends Phaser.Scene {
  private client!: Client;
  private room?: Room<WorldState>;
  private avatars = new Map<string, AvatarVisual>();
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private statusText!: Phaser.GameObjects.Text;
  private crowdText!: Phaser.GameObjects.Text;
  private helpHud!: Phaser.GameObjects.Container;
  private lastIntent: MoveIntent = { x: 0, y: 0 };
  private myAvatarId?: string;
  private isHost = false;

  private bubbleManager!: BubbleManager;
  private chatFeed!: ChatFeed;
  private queuePanel!: QueuePanel;
  private votePanel!: VotePanel;

  constructor() {
    super("WorldScene");
  }

  create() {
    this.isHost = new URLSearchParams(location.search).has("host");

    this.drawPlaza();

    this.cameras.main.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    this.fitZoom();
    this.scale.on("resize", () => this.fitZoom());

    this.bubbleManager = new BubbleManager(this);
    this.chatFeed = new ChatFeed(this);
    this.queuePanel = new QueuePanel(this);
    this.votePanel = new VotePanel(this);

    this.statusText = this.add
      .text(12, 12, "Conectando…", { fontSize: "14px", color: "#ffd23f", fontFamily: "monospace" })
      .setScrollFactor(0)
      .setDepth(2000);

    this.crowdText = this.add
      .text(12, 32, "", { fontSize: "13px", color: "#9fe8c0", fontFamily: "monospace" })
      .setScrollFactor(0)
      .setDepth(2000);

    this.createHelpHud();

    if (this.input.keyboard) {
      this.keys = this.input.keyboard.addKeys(
        "W,A,S,D,UP,LEFT,DOWN,RIGHT,N,V,C,T"
      ) as Record<string, Phaser.Input.Keyboard.Key>;

      // Atajos de teclado del Host
      this.keys.N?.on("down", () => {
        if (this.isHost && this.room) this.room.send("host_next");
      });

      this.keys.V?.on("down", () => {
        if (this.isHost && this.room) {
          this.room.send("host_vote", {
            question: "¿A dónde vamos?",
            labelA: "Plaza",
            placeA: "fuente",
            labelB: "Escenario",
            placeB: "escenario",
          });
        }
      });

      this.keys.C?.on("down", () => {
        if (this.isHost && this.room) this.room.send("host_clear");
      });

      // El chat se puede esconder: a veces querés la plaza limpia en cámara.
      this.keys.T?.on("down", () => this.chatFeed.toggle());
    }

    void this.connectServer();
  }

  private createHelpHud(): void {
    const bg = this.add.graphics();
    bg.fillStyle(0x000000, 0.6);
    bg.fillRoundedRect(0, 0, 290, 76, 8);

    const title = this.add.text(10, 6, "COMANDOS DE CHAT:", {
      fontSize: "10px",
      color: "#facc15",
      fontFamily: "monospace",
      fontStyle: "bold",
    });

    const col1 = this.add.text(
      10,
      22,
      "!ir <lugar>  ·  !seguirme  ·  !parar\n!bailar  ·  !saltar  ·  !saludar",
      { fontSize: "11px", color: "#e2e8f0", fontFamily: "monospace" }
    );

    const col2 = this.add.text(10, 54, "!fila (para hablar)  ·  !color <1-10>", {
      fontSize: "11px",
      color: "#67e8f9",
      fontFamily: "monospace",
    });

    this.helpHud = this.add
      .container(12, this.scale.height - 88, [bg, title, col1, col2])
      .setScrollFactor(0)
      .setDepth(1800);

    this.scale.on("resize", (gameSize: { height: number }) => {
      this.helpHud.setPosition(12, gameSize.height - 88);
    });
  }

  private fitZoom() {
    const zoom = Math.max(this.scale.width / WORLD_WIDTH, this.scale.height / WORLD_HEIGHT, 1);
    this.cameras.main.setZoom(zoom);
  }

  /**
   * Dibuja la plaza.
   *
   * Estilo limpio con sombras, no pixel art: los avatares son fotos redondas de
   * TikTok y el pixel art de 16px al lado se ve como dos juegos distintos pegados.
   *
   * Todo se dibuja una sola vez en un Graphics estático. Los rectangulos de SOLIDS
   * siguen siendo exactamente los mismos que colisiona el servidor: cambia como se
   * ven, no donde estan.
   */
  private drawPlaza() {
    const g = this.add.graphics().setDepth(-20);
    const rnd = new Phaser.Math.RandomDataGenerator(["live3d-plaza"]);

    // --- Pasto: tres tonos en parches irregulares. El damero anterior se leia como
    // un mantel; esto parece cesped.
    g.fillStyle(0x2f6b3f, 1);
    g.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    for (const [tono, cantidad, radio] of [
      [0x35764a, 260, 90],
      [0x3c8152, 180, 60],
    ] as const) {
      g.fillStyle(tono, 1);
      for (let i = 0; i < cantidad; i++) {
        g.fillCircle(rnd.between(0, WORLD_WIDTH), rnd.between(0, WORLD_HEIGHT), rnd.between(20, radio));
      }
    }

    // Matas de pasto sueltas, para que no quede una alfombra lisa
    g.fillStyle(0x286038, 0.55);
    for (let i = 0; i < 700; i++) {
      const x = rnd.between(0, WORLD_WIDTH);
      const y = rnd.between(0, WORLD_HEIGHT);
      g.fillRect(x, y, 3, rnd.between(3, 7));
    }

    // --- Senderos, con borde de piedra a los costados
    const anchoCamino = 116;
    const cx = WORLD_WIDTH / 2;
    const cy = WORLD_HEIGHT / 2;

    g.fillStyle(0x8a7354, 1);
    g.fillRect(cx - anchoCamino / 2 - 5, 0, anchoCamino + 10, WORLD_HEIGHT);
    g.fillRect(0, cy - anchoCamino / 2 - 5, WORLD_WIDTH, anchoCamino + 10);

    g.fillStyle(0xbfa47b, 1);
    g.fillRect(cx - anchoCamino / 2, 0, anchoCamino, WORLD_HEIGHT);
    g.fillRect(0, cy - anchoCamino / 2, WORLD_WIDTH, anchoCamino);

    // Textura de baldosas del sendero
    g.fillStyle(0xb39b74, 0.6);
    for (let y = 0; y < WORLD_HEIGHT; y += 34) {
      g.fillRect(cx - anchoCamino / 2, y, anchoCamino, 2);
    }
    for (let x = 0; x < WORLD_WIDTH; x += 34) {
      g.fillRect(x, cy - anchoCamino / 2, 2, anchoCamino);
    }

    // --- Plazoleta circular, en anillos concentricos
    g.fillStyle(0x8a7354, 1);
    g.fillCircle(cx, cy, 196);
    g.fillStyle(0xcbb489, 1);
    g.fillCircle(cx, cy, 190);
    g.fillStyle(0xc0a87c, 1);
    g.fillCircle(cx, cy, 150);
    g.fillStyle(0xcbb489, 1);
    g.fillCircle(cx, cy, 120);

    // --- Canteros de flores en las esquinas de la plazoleta
    for (const [fx, fy] of [
      [cx - 150, cy - 150],
      [cx + 150, cy - 150],
      [cx - 150, cy + 150],
      [cx + 150, cy + 150],
    ]) {
      g.fillStyle(0x1f4d2c, 1);
      g.fillCircle(fx, fy, 26);
      g.fillStyle(0x2f6b3f, 1);
      g.fillCircle(fx, fy, 22);
      for (const color of [0xe8617d, 0xf0c04a, 0xe89a4a]) {
        g.fillStyle(color, 1);
        for (let i = 0; i < 5; i++) {
          g.fillCircle(fx + rnd.between(-15, 15), fy + rnd.between(-15, 15), 3);
        }
      }
    }

    this.drawSolids(g, rnd);

    // --- Viñeta: oscurece los bordes del mundo para que la vista caiga al centro
    g.fillStyle(0x14301d, 1);
    g.fillRect(0, 0, WORLD_WIDTH, 10);
    g.fillRect(0, WORLD_HEIGHT - 10, WORLD_WIDTH, 10);
    g.fillRect(0, 0, 10, WORLD_HEIGHT);
    g.fillRect(WORLD_WIDTH - 10, 0, 10, WORLD_HEIGHT);

    this.drawPlaceLabels();
  }

  /**
   * Los obstaculos. Cada rectangulo de SOLIDS se dibuja como lo que representa, con
   * su sombra proyectada abajo a la derecha: la sombra es lo que hace que el mundo
   * deje de verse plano.
   */
  private drawSolids(g: Phaser.GameObjects.Graphics, rnd: Phaser.Math.RandomDataGenerator) {
    const cx = WORLD_WIDTH / 2;
    const cy = WORLD_HEIGHT / 2;

    // Sombras de todo, primero, para que ninguna quede encima de un objeto
    g.fillStyle(0x000000, 0.22);
    for (const s of SOLIDS) {
      g.fillRoundedRect(s.x + 7, s.y + 9, s.w, s.h, 6);
    }

    // --- Fuente (580,580,120,120)
    g.fillStyle(0x9aa6ad, 1);
    g.fillCircle(cx, cy, 62);
    g.fillStyle(0xb9c4c9, 1);
    g.fillCircle(cx, cy, 56);
    g.fillStyle(0x2f7fa8, 1);
    g.fillCircle(cx, cy, 46);
    g.fillStyle(0x49a6d4, 1);
    g.fillCircle(cx, cy, 42);
    g.fillStyle(0x7fc9ea, 0.7);
    g.fillCircle(cx - 10, cy - 10, 14);
    // Columna del centro
    g.fillStyle(0x8e9aa1, 1);
    g.fillCircle(cx, cy, 14);
    g.fillStyle(0xc3ced3, 1);
    g.fillCircle(cx, cy - 3, 11);

    // --- Escenario (540,250,200,110): tarima de madera
    g.fillStyle(0x6b4526, 1);
    g.fillRoundedRect(540, 250, 200, 110, 6);
    g.fillStyle(0x8a5b33, 1);
    g.fillRoundedRect(540, 250, 200, 96, 6);
    g.fillStyle(0x74492a, 0.8);
    for (let i = 0; i < 200; i += 22) {
      g.fillRect(540 + i, 252, 2, 92);
    }
    g.fillStyle(0xc2452f, 1);
    g.fillRect(540, 250, 200, 8);

    // --- Cantero de arboles (900,740,130,130)
    g.fillStyle(0x4a3625, 1);
    g.fillRoundedRect(900, 740, 130, 130, 8);
    g.fillStyle(0x5c4430, 1);
    g.fillRoundedRect(904, 744, 122, 122, 8);
    for (const [tx, ty, r] of [
      [938, 786, 30],
      [994, 812, 26],
      [948, 840, 24],
    ] as const) {
      g.fillStyle(0x000000, 0.18);
      g.fillCircle(tx + 5, ty + 7, r);
      g.fillStyle(0x1d4e2b, 1);
      g.fillCircle(tx, ty, r);
      g.fillStyle(0x2a6e3a, 1);
      g.fillCircle(tx - 4, ty - 5, r - 6);
      g.fillStyle(0x379048, 0.9);
      g.fillCircle(tx - 8, ty - 10, r - 14);
    }

    // --- Bancos (270,700,120,30) y (270,810,120,30)
    for (const by of [700, 810]) {
      g.fillStyle(0x5a4029, 1);
      g.fillRoundedRect(270, by, 120, 30, 4);
      g.fillStyle(0x8a6236, 1);
      g.fillRoundedRect(270, by, 120, 22, 4);
      g.fillStyle(0x6f4e2b, 1);
      for (let i = 4; i < 120; i += 16) {
        g.fillRect(270 + i, by + 3, 3, 16);
      }
      g.fillStyle(0x3d3d3d, 1);
      g.fillRect(280, by + 24, 8, 6);
      g.fillRect(372, by + 24, 8, 6);
    }

    // --- Farolas: decoracion sin colision, marcan el sendero
    for (const [lx, ly] of [
      [cx - 90, cy - 230],
      [cx + 90, cy - 230],
      [cx - 90, cy + 230],
      [cx + 90, cy + 230],
    ]) {
      g.fillStyle(0x000000, 0.2);
      g.fillEllipse(lx + 4, ly + 6, 18, 8);
      g.fillStyle(0x37414a, 1);
      g.fillRect(lx - 2, ly - 26, 4, 26);
      g.fillStyle(0xffd98a, 1);
      g.fillCircle(lx, ly - 30, 7);
      g.fillStyle(0xfff3cd, 0.25);
      g.fillCircle(lx, ly - 30, 16);
    }

    void rnd;
  }

  private drawPlaceLabels() {
    for (const place of PLACES) {
      this.add
        .text(place.x, place.y - place.radius - 8, place.label.toUpperCase(), {
          fontSize: "12px",
          color: "#ffffff",
          fontFamily: "sans-serif",
          fontStyle: "bold",
          stroke: "#14301d",
          strokeThickness: 4,
        })
        .setOrigin(0.5)
        .setAlpha(0.45)
        .setDepth(-15);
    }
  }

  private async connectServer() {
    const serverUrl = import.meta.env.VITE_SERVER_URL || "ws://localhost:2567";
    this.client = new Client(serverUrl);

    const token = new URLSearchParams(location.search).get("host") ?? undefined;

    try {
      this.room = await this.client.joinOrCreate<WorldState>("world", { token });
    } catch (err) {
      console.error("Error al conectar con Colyseus:", err);
      this.statusText.setText("No se pudo conectar al servidor").setColor("#ff6b6b");
      return;
    }

    this.statusText.setText(
      this.isHost
        ? "HOST — WASD (Moverte) · N (Avanzar fila) · V (Votar) · C (Limpiar)"
        : "Conectado — Comenta en TikTok para interactuar"
    );
    this.statusText.setColor("#6bff9e");

    const $ = getStateCallbacks(this.room);

    $(this.room.state).players.onAdd((player: PlayerState, avatarId: string) => {
      this.addAvatar(player, avatarId);
    });

    $(this.room.state).players.onRemove((_player: PlayerState, avatarId: string) => {
      this.bubbleManager.removeBubble(avatarId);
      this.avatars.get(avatarId)?.container.destroy();
      this.avatars.delete(avatarId);
    });

    // Mensajes del servidor para burbujas efímeras
    this.room.onMessage("bubble", (msg: BubbleMessage) => {
      // Comentar es lo que "enciende" tu nombre sobre la cabeza.
      const v = this.avatars.get(msg.avatarId);
      if (v) v.nameUntil = Date.now() + NAME_VISIBLE_MS;
      this.chatFeed.add(msg);
      this.bubbleManager.showBubble(msg, (id) => {
        const av = this.avatars.get(id);
        return av ? { x: av.container.x, y: av.container.y } : undefined;
      });
    });

    this.room.onMessage("clear_bubbles", () => {
      this.bubbleManager.clearAll();
      this.chatFeed.clear();
    });
  }

  private addAvatar(player: PlayerState, avatarId: string) {
    const isMine = !player.userId || player.isHost === this.isHost;
    const size = player.isHost ? 28 : 22;

    const body = this.add.circle(0, 0, size / 2, player.tint);
    body.setStrokeStyle(2, player.isHost ? 0xffffff : 0x1b2b1f, 0.9);

    const initial = this.add
      .text(0, 0, (player.nickname || player.uniqueId || "?").slice(0, 1).toUpperCase(), {
        fontSize: `${Math.round(size * 0.62)}px`,
        color: "#1b2b1f",
        fontFamily: "sans-serif",
        fontStyle: "bold",
      })
      .setOrigin(0.5);

    const label = this.add
      .text(0, -size / 2 - 12, player.nickname || player.uniqueId, {
        fontSize: player.isHost ? "14px" : "11px",
        color: "#ffffff",
        fontFamily: "sans-serif",
        stroke: "#000000",
        strokeThickness: 3,
      })
      .setOrigin(0.5);

    const emoteBadge = this.add
      .text(0, -size / 2 - 26, "", {
        fontSize: "14px",
      })
      .setOrigin(0.5)
      .setVisible(false);

    const container = this.add.container(player.x, player.y, [body, initial, label, emoteBadge]);
    container.setDepth(player.y);

    const visual: AvatarVisual = {
      container,
      body,
      label,
      initial,
      emoteBadge,
      size,
      targetX: player.x,
      targetY: player.y,
      emote: player.emote,
      tint: player.tint,
      // Recien aparecido: se muestra el nombre un rato para que se note quien llego.
      nameUntil: Date.now() + NAME_VISIBLE_MS,
    };
    this.avatars.set(avatarId, visual);
    this.requestPhoto(visual, avatarId, player.avatarUrl);

    if (player.isHost) {
      this.cameras.main.startFollow(container, true, 0.08, 0.08);
    } else if (isMine && !this.myAvatarId) {
      this.myAvatarId = avatarId;
      if (!this.hostPresent()) this.cameras.main.startFollow(container, true, 0.08, 0.08);
    }

    const $ = getStateCallbacks(this.room!);
    $(player).onChange(() => {
      visual.targetX = player.x;
      visual.targetY = player.y;
      visual.emote = player.emote;

      if (visual.tint !== player.tint) {
        visual.tint = player.tint;
        visual.body.setFillStyle(player.tint);
      }

      if (label.text !== player.nickname && player.nickname) {
        label.setText(player.nickname);
      }

      // Emote visual badge
      if (player.emote === Emote.DANCE) {
        emoteBadge.setText("💃").setVisible(true);
      } else if (player.emote === Emote.JUMP) {
        emoteBadge.setText("🦘").setVisible(true);
      } else if (player.emote === Emote.WAVE) {
        emoteBadge.setText("👋").setVisible(true);
      } else {
        emoteBadge.setVisible(false);
      }

      this.requestPhoto(visual, avatarId, player.avatarUrl);
    });
  }

  private requestPhoto(visual: AvatarVisual, avatarId: string, url: string) {
    if (!url || visual.requestedUrl === url || visual.photo) return;
    visual.requestedUrl = url;

    const key = `av_${avatarId}`;
    if (this.textures.exists(key)) {
      this.attachPhoto(visual, key);
      return;
    }

    this.load.image(key, url);
    this.load.once(`filecomplete-image-${key}`, () => this.attachPhoto(visual, key));
    this.load.once(`fileerror-image-${key}`, () => {
      visual.requestedUrl = undefined;
    });
    if (!this.load.isLoading()) this.load.start();
  }

  private attachPhoto(visual: AvatarVisual, key: string) {
    if (visual.photo || !visual.container.active) return;

    const circleKey = makeCircularTexture(this, key);
    const photo = this.add.image(0, 0, circleKey).setDisplaySize(visual.size, visual.size);
    visual.photo = photo;
    visual.container.addAt(photo, visual.container.length - 2);
    visual.initial.setVisible(false);
    visual.body.setRadius(visual.size / 2 + 2);
  }

  private hostPresent(): boolean {
    return this.room?.state.players.get("host") !== undefined;
  }

  /**
   * Decide de quién se ve el nombre.
   *
   * Se muestra solo de quien está participando; el resto queda como una multitud de
   * círculos con foto, que es como se ve bien. Mostrar los 80 nombres a la vez los
   * superpone hasta que no se lee ninguno — ni siquiera el de los que sí importan.
   */
  private updateNameVisibility(
    avatarId: string,
    visual: AvatarVisual,
    hostPos: { x: number; y: number } | undefined,
    now: number
  ): void {
    const player = this.room?.state.players.get(avatarId);
    if (!player) return;

    const cerca =
      hostPos !== undefined &&
      Math.hypot(player.x - hostPos.x, player.y - hostPos.y) < NAME_NEAR_HOST;

    const visible =
      player.isHost ||
      player.queuePos >= 0 ||
      player.behavior === Behavior.FOLLOW_HOST ||
      player.controlled ||
      visual.nameUntil > now ||
      cerca;

    if (visual.label.visible !== visible) visual.label.setVisible(visible);
  }

  update() {
    const hostPlayer = this.room ? this.getHostPlayer() : undefined;
    const hostPos = hostPlayer
      ? { x: hostPlayer.x, y: hostPlayer.y, dir: hostPlayer.dir }
      : undefined;

    const now = Date.now();

    // Interpolación y animaciones de avatar
    for (const [avatarId, visual] of this.avatars) {
      const c = visual.container;
      this.updateNameVisibility(avatarId, visual, hostPos, now);
      c.x += (visual.targetX - c.x) * LERP;
      let targetY = visual.targetY;

      // Animaciones de Emotes
      if (visual.emote === Emote.DANCE) {
        c.rotation = Math.sin(this.time.now / 120) * 0.18;
      } else if (visual.emote === Emote.JUMP) {
        const hop = Math.abs(Math.sin(this.time.now / 130)) * 12;
        targetY -= hop;
        c.rotation = 0;
      } else if (visual.emote === Emote.WAVE) {
        c.rotation = Math.sin(this.time.now / 100) * 0.12;
      } else {
        c.rotation = 0;
      }

      c.y += (targetY - c.y) * LERP;
      c.setDepth(c.y);
    }

    // Actualizar burbujas
    this.bubbleManager.update((id) => {
      const av = this.avatars.get(id);
      return av ? { x: av.container.x, y: av.container.y } : undefined;
    });

    // Actualizar paneles de Fila y Votación
    if (this.room) {
      this.queuePanel.update(this.room.state.queue, hostPos);
      this.votePanel.update(this.room.state.vote);

      if (this.crowdText) {
        this.crowdText.setText(`👥 ${this.room.state.players.size} en la plaza`);
      }
    }

    if (!this.room || !this.keys) return;

    let x = 0;
    let y = 0;
    if (this.keys.A?.isDown || this.keys.LEFT?.isDown) x -= 1;
    if (this.keys.D?.isDown || this.keys.RIGHT?.isDown) x += 1;
    if (this.keys.W?.isDown || this.keys.UP?.isDown) y -= 1;
    if (this.keys.S?.isDown || this.keys.DOWN?.isDown) y += 1;

    if (x === this.lastIntent.x && y === this.lastIntent.y) return;
    this.lastIntent = { x, y };
    this.room.send("move", this.lastIntent);
  }

  private getHostPlayer(): PlayerState | undefined {
    if (!this.room) return undefined;
    for (const p of this.room.state.players.values()) {
      if (p.isHost) return p;
    }
    return undefined;
  }
}
