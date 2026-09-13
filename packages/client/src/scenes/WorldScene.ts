import Phaser from "phaser";
import { Client, Room, getStateCallbacks } from "@colyseus/sdk";
import {
  PLACES,
  SOLIDS,
  TILE_SIZE,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type MoveIntent,
  type PlayerState,
  type WorldState,
} from "@live3d/shared";

interface AvatarVisual {
  container: Phaser.GameObjects.Container;
  body: Phaser.GameObjects.Rectangle;
  label: Phaser.GameObjects.Text;
  /** Posición autoritativa del servidor. El container interpola hacia acá. */
  targetX: number;
  targetY: number;
}

/** El servidor corre a 20 Hz; sin interpolar, los avatares se moverían a los saltos. */
const LERP = 0.22;

export class WorldScene extends Phaser.Scene {
  private client!: Client;
  private room?: Room<WorldState>;
  private avatars = new Map<string, AvatarVisual>();
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private statusText!: Phaser.GameObjects.Text;
  private crowdText!: Phaser.GameObjects.Text;
  private lastIntent: MoveIntent = { x: 0, y: 0 };
  private myAvatarId?: string;
  private isHost = false;

  constructor() {
    super("WorldScene");
  }

  create() {
    this.isHost = new URLSearchParams(location.search).has("host");

    this.drawPlaza();

    this.cameras.main.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    this.fitZoom();
    this.scale.on("resize", () => this.fitZoom());

    this.statusText = this.add
      .text(12, 12, "Conectando…", { fontSize: "14px", color: "#ffd23f", fontFamily: "monospace" })
      .setScrollFactor(0)
      .setDepth(1000);

    this.crowdText = this.add
      .text(12, 32, "", { fontSize: "13px", color: "#9fe8c0", fontFamily: "monospace" })
      .setScrollFactor(0)
      .setDepth(1000);

    if (this.input.keyboard) {
      this.keys = this.input.keyboard.addKeys("W,A,S,D,UP,LEFT,DOWN,RIGHT") as Record<
        string,
        Phaser.Input.Keyboard.Key
      >;
    }

    void this.connectServer();
  }

  /**
   * Zoom mínimo para que el mundo tape toda la ventana.
   *
   * Con la cámara limitada a los bordes del mundo, si el mundo dibujado es más chico
   * que la ventana quedan franjas negras al costado — feo, y en un live es peor.
   */
  private fitZoom() {
    const zoom = Math.max(this.scale.width / WORLD_WIDTH, this.scale.height / WORLD_HEIGHT, 1);
    this.cameras.main.setZoom(zoom);
  }

  /**
   * La plaza dibujada a mano con formas. En la Fase 6 esto lo reemplaza el mapa de
   * Tiled con tilesets de Kenney; por ahora alcanza para ver a la gente moverse.
   */
  private drawPlaza() {
    const g = this.add.graphics().setDepth(-10);

    // Pasto
    g.fillStyle(0x3f7d4a, 1);
    g.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    // Textura sutil del pasto para que no sea un plano verde muerto
    g.fillStyle(0x448552, 1);
    for (let y = 0; y < WORLD_HEIGHT; y += TILE_SIZE) {
      for (let x = 0; x < WORLD_WIDTH; x += TILE_SIZE) {
        if ((x / TILE_SIZE + y / TILE_SIZE) % 2 === 0) g.fillRect(x, y, TILE_SIZE, TILE_SIZE);
      }
    }

    // Senderos en cruz hacia el centro
    g.fillStyle(0xc2a878, 1);
    g.fillRect(WORLD_WIDTH / 2 - 56, 0, 112, WORLD_HEIGHT);
    g.fillRect(0, WORLD_HEIGHT / 2 - 56, WORLD_WIDTH, 112);

    // Plazoleta circular del centro
    g.fillStyle(0xd4bc90, 1);
    g.fillCircle(WORLD_WIDTH / 2, WORLD_HEIGHT / 2, 190);

    // Obstáculos: exactamente los mismos rectángulos que colisiona el servidor
    for (const s of SOLIDS) {
      g.fillStyle(0x2f4858, 1);
      g.fillRect(s.x + 3, s.y + 5, s.w, s.h);
      g.fillStyle(0x6d8a96, 1);
      g.fillRect(s.x, s.y, s.w, s.h);
    }

    // Agua de la fuente
    g.fillStyle(0x4aa3d4, 1);
    g.fillRect(596, 596, 88, 88);

    // Borde del mundo
    g.lineStyle(6, 0x25402c, 1);
    g.strokeRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    for (const place of PLACES) {
      this.add
        .text(place.x, place.y - place.radius - 6, place.label, {
          fontSize: "13px",
          color: "#ffffff",
          fontFamily: "sans-serif",
        })
        .setOrigin(0.5)
        .setAlpha(0.5)
        .setDepth(-5);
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

    this.statusText.setText(this.isHost ? "HOST — WASD para moverte" : "Conectado — WASD");
    this.statusText.setColor("#6bff9e");

    // El proxy se aplica al estado RAÍZ y se navega la propiedad:
    // `$(state).players.onAdd(...)`. Aplicarlo directo a la colección
    // (`$(state.players).onAdd`) no tira error pero NUNCA dispara.
    const $ = getStateCallbacks(this.room);

    $(this.room.state).players.onAdd((player: PlayerState, avatarId: string) => {
      this.addAvatar(player, avatarId);
    });

    $(this.room.state).players.onRemove((_player: PlayerState, avatarId: string) => {
      this.avatars.get(avatarId)?.container.destroy();
      this.avatars.delete(avatarId);
    });
  }

  private addAvatar(player: PlayerState, avatarId: string) {
    const isMine = !player.userId || player.isHost === this.isHost;
    const size = player.isHost ? 26 : 20;

    const body = this.add.rectangle(0, 0, size, size, player.tint);
    body.setStrokeStyle(2, player.isHost ? 0xffffff : 0x1b2b1f, 0.9);

    const label = this.add
      .text(0, -size / 2 - 12, player.nickname || player.uniqueId, {
        fontSize: player.isHost ? "14px" : "11px",
        color: "#ffffff",
        fontFamily: "sans-serif",
        stroke: "#000000",
        strokeThickness: 3,
      })
      .setOrigin(0.5);

    const container = this.add.container(player.x, player.y, [body, label]);
    container.setDepth(player.y);

    const visual: AvatarVisual = { container, body, label, targetX: player.x, targetY: player.y };
    this.avatars.set(avatarId, visual);

    // La cámara sigue al host. Si no hay host conectado, sigue a tu propio avatar.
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
      if (label.text !== player.nickname && player.nickname) label.setText(player.nickname);
    });
  }

  private hostPresent(): boolean {
    return this.room?.state.players.get("host") !== undefined;
  }

  update() {
    // Interpolación hacia la posición autoritativa.
    for (const visual of this.avatars.values()) {
      const c = visual.container;
      c.x += (visual.targetX - c.x) * LERP;
      c.y += (visual.targetY - c.y) * LERP;
      c.setDepth(c.y); // los de más abajo tapan a los de más arriba
    }

    if (this.crowdText && this.room) {
      this.crowdText.setText(`👥 ${this.room.state.players.size} en la plaza`);
    }

    if (!this.room || !this.keys) return;

    let x = 0;
    let y = 0;
    if (this.keys.A?.isDown || this.keys.LEFT?.isDown) x -= 1;
    if (this.keys.D?.isDown || this.keys.RIGHT?.isDown) x += 1;
    if (this.keys.W?.isDown || this.keys.UP?.isDown) y -= 1;
    if (this.keys.S?.isDown || this.keys.DOWN?.isDown) y += 1;

    // El servidor guarda la última intención y la aplica en su propio tick, así que
    // hay que avisarle también cuando se sueltan las teclas (si no, sigue caminando solo).
    // Y solo cuando cambia: mandar 60 mensajes por segundo por cliente no escala.
    if (x === this.lastIntent.x && y === this.lastIntent.y) return;
    this.lastIntent = { x, y };
    this.room.send("move", this.lastIntent);
  }
}
