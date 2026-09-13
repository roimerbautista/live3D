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
  /** Elipse en el piso. Sin esto los avatares parecen calcomanias pegadas al fondo. */
  shadow: Phaser.GameObjects.Ellipse;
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

    // Recien acá existe toda la interfaz: fitZoom() ya corrió antes de que estuviera.
    this.layoutUI();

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
      .container(0, 0, [bg, title, col1, col2])
      .setScrollFactor(0)
      .setDepth(1800);
  }

  /**
   * Posiciona TODA la interfaz, compensando el zoom de la camara.
   *
   * `setScrollFactor(0)` fija un objeto contra el scroll, pero NO contra el zoom: la
   * camara igual lo escala y lo desplaza alrededor de su centro. Como el zoom se
   * adapta al tamano de la ventana, en pantallas grandes la interfaz se iba
   * literalmente fuera de pantalla — por eso "no aparecia".
   *
   * La correccion: escalar 1/zoom y ubicar en la coordenada que, despues de aplicar
   * la transformacion de la camara, cae donde queremos.
   */
  private layoutUI(): void {
    // fitZoom() corre antes de que exista la interfaz (hace falta la camara lista
    // para dibujar el mundo). Si no se sale acá, la primera llamada revienta al leer
    // this.chatFeed.height y la excepcion aborta create(): pantalla negra entera,
    // sin plaza, sin avatares y sin ningun cartel.
    if (!this.chatFeed || !this.helpHud || !this.statusText) return;

    const zoom = this.cameras.main.zoom;
    const w = this.scale.width;
    const h = this.scale.height;
    const cx = w / 2;
    const cy = h / 2;

    const anclar = (
      obj: Phaser.GameObjects.Components.Transform | undefined,
      sx: number,
      sy: number
    ) => {
      if (!obj) return;
      obj.setScale(1 / zoom);
      obj.setPosition((sx - cx) / zoom + cx, (sy - cy) / zoom + cy);
    };

    const MARGEN = 12;
    const ALTO_AYUDA = 76;

    anclar(this.statusText, MARGEN, MARGEN);
    anclar(this.crowdText, MARGEN, MARGEN + 20);
    anclar(this.votePanel?.root, cx, 52);
    anclar(this.queuePanel?.root, w - 150, 90);

    // El chat va apilado ARRIBA de la ayuda de comandos: antes los dos estaban
    // anclados abajo a la izquierda y se superponian.
    const yAyuda = h - ALTO_AYUDA - MARGEN;
    anclar(this.helpHud, MARGEN, yAyuda);
    anclar(this.chatFeed?.root, MARGEN, yAyuda - this.chatFeed.height - 10);
  }

  private fitZoom() {
    const zoom = Math.max(this.scale.width / WORLD_WIDTH, this.scale.height / WORLD_HEIGHT, 1);
    this.cameras.main.setZoom(zoom);
    // La interfaz depende del zoom, asi que se reubica junto con el.
    this.layoutUI();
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
  /**
   * Dibuja la plaza en un canvas 2D y la registra como una textura.
   *
   * No usa Graphics ni RenderTexture: con ~1500 operaciones de dibujo, el Graphics
   * de Phaser 4 no llego a renderizar, y `RenderTexture.draw()` de un Graphics suelto
   * tampoco pinto nada (quedaba el fondo pelado con los avatares encima). Canvas 2D
   * es el mismo camino que ya se usa para recortar las fotos redondas, y funciona.
   *
   * Estilo limpio con sombras, no pixel art: los avatares son fotos redondas de
   * TikTok y el pixel art de 16px al lado se ve como dos juegos pegados con cinta.
   */
  private drawPlaza() {
    const KEY = "plaza";

    if (!this.textures.exists(KEY)) {
      const canvas = document.createElement("canvas");
      canvas.width = WORLD_WIDTH;
      canvas.height = WORLD_HEIGHT;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        this.paintPlaza(ctx);
        this.textures.addCanvas(KEY, canvas);
      }
    }

    if (this.textures.exists(KEY)) {
      this.add.image(0, 0, KEY).setOrigin(0, 0).setDepth(-20);
    }

    this.drawPlaceLabels();
  }

  private paintPlaza(ctx: CanvasRenderingContext2D) {
    const cx = WORLD_WIDTH / 2;
    const cy = WORLD_HEIGHT / 2;
    const rnd = new Phaser.Math.RandomDataGenerator(["live3d-plaza"]);

    const circulo = (x: number, y: number, r: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };
    const rect = (x: number, y: number, w: number, h: number, color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    };

    // --- Pasto: tonos en parches irregulares. El damero anterior parecia un mantel.
    rect(0, 0, WORLD_WIDTH, WORLD_HEIGHT, "#2f6b3f");
    for (const [tono, cantidad, radio] of [
      ["#35764a", 260, 90],
      ["#3c8152", 180, 60],
    ] as const) {
      for (let i = 0; i < cantidad; i++) {
        circulo(rnd.between(0, WORLD_WIDTH), rnd.between(0, WORLD_HEIGHT), rnd.between(20, radio), tono);
      }
    }
    ctx.fillStyle = "rgba(40,96,56,0.55)";
    for (let i = 0; i < 900; i++) {
      ctx.fillRect(rnd.between(0, WORLD_WIDTH), rnd.between(0, WORLD_HEIGHT), 3, rnd.between(3, 7));
    }

    // --- Senderos con borde de piedra
    const ancho = 116;
    rect(cx - ancho / 2 - 5, 0, ancho + 10, WORLD_HEIGHT, "#8a7354");
    rect(0, cy - ancho / 2 - 5, WORLD_WIDTH, ancho + 10, "#8a7354");
    rect(cx - ancho / 2, 0, ancho, WORLD_HEIGHT, "#bfa47b");
    rect(0, cy - ancho / 2, WORLD_WIDTH, ancho, "#bfa47b");

    ctx.fillStyle = "rgba(179,155,116,0.6)";
    for (let y = 0; y < WORLD_HEIGHT; y += 34) ctx.fillRect(cx - ancho / 2, y, ancho, 2);
    for (let x = 0; x < WORLD_WIDTH; x += 34) ctx.fillRect(x, cy - ancho / 2, 2, ancho);

    // --- Plazoleta en anillos
    circulo(cx, cy, 196, "#8a7354");
    circulo(cx, cy, 190, "#cbb489");
    circulo(cx, cy, 150, "#c0a87c");
    circulo(cx, cy, 120, "#cbb489");

    // --- Canteros de flores
    for (const [fx, fy] of [
      [cx - 150, cy - 150], [cx + 150, cy - 150],
      [cx - 150, cy + 150], [cx + 150, cy + 150],
    ]) {
      circulo(fx, fy, 26, "#1f4d2c");
      circulo(fx, fy, 22, "#2f6b3f");
      for (const color of ["#e8617d", "#f0c04a", "#e89a4a"]) {
        for (let i = 0; i < 5; i++) {
          circulo(fx + rnd.between(-15, 15), fy + rnd.between(-15, 15), 3, color);
        }
      }
    }

    // --- Sombras de los obstaculos, todas juntas antes de dibujarlos
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    for (const s of SOLIDS) ctx.fillRect(s.x + 7, s.y + 9, s.w, s.h);

    // --- Fuente
    circulo(cx, cy, 62, "#9aa6ad");
    circulo(cx, cy, 56, "#b9c4c9");
    circulo(cx, cy, 46, "#2f7fa8");
    circulo(cx, cy, 42, "#49a6d4");
    ctx.fillStyle = "rgba(127,201,234,0.7)";
    ctx.beginPath(); ctx.arc(cx - 10, cy - 10, 14, 0, Math.PI * 2); ctx.fill();
    circulo(cx, cy, 14, "#8e9aa1");
    circulo(cx, cy - 3, 11, "#c3ced3");

    // --- Escenario: tarima de madera
    rect(540, 250, 200, 110, "#6b4526");
    rect(540, 250, 200, 96, "#8a5b33");
    ctx.fillStyle = "rgba(116,73,42,0.8)";
    for (let i = 0; i < 200; i += 22) ctx.fillRect(540 + i, 252, 2, 92);
    rect(540, 250, 200, 8, "#c2452f");

    // --- Cantero con arboles
    rect(900, 740, 130, 130, "#4a3625");
    rect(904, 744, 122, 122, "#5c4430");
    for (const [tx, ty, r] of [[938, 786, 30], [994, 812, 26], [948, 840, 24]] as const) {
      ctx.fillStyle = "rgba(0,0,0,0.18)";
      ctx.beginPath(); ctx.arc(tx + 5, ty + 7, r, 0, Math.PI * 2); ctx.fill();
      circulo(tx, ty, r, "#1d4e2b");
      circulo(tx - 4, ty - 5, r - 6, "#2a6e3a");
      circulo(tx - 8, ty - 10, Math.max(2, r - 14), "#379048");
    }

    // --- Bancos de madera
    for (const by of [700, 810]) {
      rect(270, by, 120, 30, "#5a4029");
      rect(270, by, 120, 22, "#8a6236");
      for (let i = 4; i < 120; i += 16) rect(270 + i, by + 3, 3, 16, "#6f4e2b");
      rect(280, by + 24, 8, 6, "#3d3d3d");
      rect(372, by + 24, 8, 6, "#3d3d3d");
    }

    // --- Farolas (decoracion, sin colision)
    for (const [lx, ly] of [
      [cx - 90, cy - 230], [cx + 90, cy - 230],
      [cx - 90, cy + 230], [cx + 90, cy + 230],
    ]) {
      rect(lx - 2, ly - 26, 4, 26, "#37414a");
      circulo(lx, ly - 30, 7, "#ffd98a");
      ctx.fillStyle = "rgba(255,243,205,0.25)";
      ctx.beginPath(); ctx.arc(lx, ly - 30, 16, 0, Math.PI * 2); ctx.fill();
    }

    // --- Borde del mundo
    rect(0, 0, WORLD_WIDTH, 10, "#14301d");
    rect(0, WORLD_HEIGHT - 10, WORLD_WIDTH, 10, "#14301d");
    rect(0, 0, 10, WORLD_HEIGHT, "#14301d");
    rect(WORLD_WIDTH - 10, 0, 10, WORLD_HEIGHT, "#14301d");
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

    const shadow = this.add.ellipse(0, size / 2 + 3, size * 0.95, size * 0.4, 0x000000, 0.28);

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

    const container = this.add.container(player.x, player.y, [shadow, body, initial, label, emoteBadge]);
    container.setDepth(player.y);

    const visual: AvatarVisual = {
      container,
      shadow,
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
        // La sombra se queda en el piso y se achica: es lo que vende el salto.
        visual.shadow.setY(visual.size / 2 + 3 + hop);
        visual.shadow.setScale(1 - hop / 40);
      } else if (visual.emote === Emote.WAVE) {
        c.rotation = Math.sin(this.time.now / 100) * 0.12;
      } else {
        c.rotation = 0;
        if (visual.shadow.scaleX !== 1) {
          visual.shadow.setScale(1);
          visual.shadow.setY(visual.size / 2 + 3);
        }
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
